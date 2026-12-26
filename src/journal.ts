import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { ManagerError } from "./errors.js";
import type { OperationError, OperationKind, OperationLifecycleAudit, OperationRecord, OperationStatus } from "./types.js";

export interface OperationJournal {
  start(kind: OperationKind, input: Record<string, unknown>, idempotencyKey?: string): Promise<OperationRecord>;
  finish(id: string, status: Exclude<OperationStatus, "running">, result?: unknown, error?: OperationError, lifecycle?: OperationLifecycleAudit): Promise<OperationRecord>;
  get(id: string): Promise<OperationRecord | undefined>;
  findByIdempotencyKey(key: string): Promise<OperationRecord | undefined>;
}

function withOptional<T extends object>(target: T, key: string, value: unknown): T {
  return value === undefined ? target : { ...target, [key]: value };
}

export class FileOperationJournal implements OperationJournal {
  constructor(private readonly filePath: string) {}

  async start(kind: OperationKind, input: Record<string, unknown>, idempotencyKey?: string): Promise<OperationRecord> {
    const record: OperationRecord = {
      id: randomUUID(),
      kind,
      status: "running",
      startedAt: new Date().toISOString(),
      input,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    };
    await this.append(record);
    return record;
  }

  async finish(id: string, status: Exclude<OperationStatus, "running">, result?: unknown, error?: OperationError, lifecycle?: OperationLifecycleAudit): Promise<OperationRecord> {
    const current = await this.get(id);
    if (!current) throw new ManagerError(`Operation '${id}' was not found.`, { code: "OPERATION_NOT_FOUND" });
    let record: OperationRecord = { ...current, status, finishedAt: new Date().toISOString() };
    record = withOptional(record, "result", result);
    record = withOptional(record, "error", error);
    record = withOptional(record, "lifecycle", lifecycle);
    await this.append(record);
    return record;
  }

  async get(id: string): Promise<OperationRecord | undefined> {
    const records = await this.readAll();
    return records.filter((record) => record.id === id).at(-1);
  }

  async findByIdempotencyKey(key: string): Promise<OperationRecord | undefined> {
    const records = await this.readAll();
    return records.filter((record) => record.idempotencyKey === key && record.status !== "running").at(-1);
  }

  private async append(record: OperationRecord): Promise<void> {
    try {
      await mkdir(path.dirname(this.filePath), { recursive: true });
      await appendFile(this.filePath, `${JSON.stringify(record)}\n`, "utf8");
    } catch (error) {
      throw new ManagerError(`Could not write operation journal '${this.filePath}'.`, { code: "JOURNAL_FAILURE", retryable: true, cause: error });
    }
  }

  private async readAll(): Promise<OperationRecord[]> {
    try {
      const content = await readFile(this.filePath, "utf8").catch((error: NodeJS.ErrnoException) => error.code === "ENOENT" ? "" : Promise.reject(error));
      return content.split("\n").filter(Boolean).map((line) => JSON.parse(line) as OperationRecord);
    } catch (error) {
      throw new ManagerError(`Could not read operation journal '${this.filePath}'.`, { code: "JOURNAL_FAILURE", retryable: true, cause: error });
    }
  }
}

export class MemoryOperationJournal implements OperationJournal {
  private readonly records = new Map<string, OperationRecord>();

  async start(kind: OperationKind, input: Record<string, unknown>, idempotencyKey?: string): Promise<OperationRecord> {
    const record: OperationRecord = {
      id: `memory-${randomUUID()}`,
      kind,
      status: "running",
      startedAt: new Date().toISOString(),
      input,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    };
    this.records.set(record.id, record);
    return record;
  }

  async finish(id: string, status: Exclude<OperationStatus, "running">, result?: unknown, error?: OperationError, lifecycle?: OperationLifecycleAudit): Promise<OperationRecord> {
    const current = this.records.get(id);
    if (!current) throw new ManagerError(`Operation '${id}' was not found.`, { code: "OPERATION_NOT_FOUND" });
    const record: OperationRecord = {
      ...current,
      status,
      finishedAt: new Date().toISOString(),
      ...(result === undefined ? {} : { result }),
      ...(error === undefined ? {} : { error }),
      ...(lifecycle === undefined ? {} : { lifecycle }),
    };
    this.records.set(id, record);
    return record;
  }

  async get(id: string): Promise<OperationRecord | undefined> {
    return this.records.get(id);
  }

  async findByIdempotencyKey(key: string): Promise<OperationRecord | undefined> {
    return [...this.records.values()].find((record) => record.idempotencyKey === key && record.status !== "running");
  }
}
