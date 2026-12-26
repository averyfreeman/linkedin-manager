import { createHash } from "node:crypto";
import { ManagerError, toManagerError } from "./errors.js";
import { LifecycleBus, type LifecycleEvent, originOf } from "./lifecycle.js";
import { hashPost } from "./post.js";
import { assertProfileChange, diffProfile } from "./profile.js";
import type { OperationJournal } from "./journal.js";
import type {
  BrowserProvider,
  BrowserTab,
  DownloadPageRequest,
  OperationError,
  OperationKind,
  OperationLifecycleAudit,
  OperationOutcome,
  OperationRecord,
  PageReview,
  PostDraft,
  ProfileChange,
  ProfilePatch,
  ProfileSnapshot,
  PublishReceipt,
  ReviewPageRequest,
  LifecycleHookFailure,
} from "./types.js";

export interface ServiceOptions {
  defaultTabId?: string;
  defaultMaxChars?: number;
  lifecycle?: LifecycleBus;
}

export interface PostPreview {
  content: string;
  characterCount: number;
  contentSha256: string;
  draft: boolean;
  sourcePath?: string;
}

function operationError(error: ManagerError): OperationError {
  return { code: error.code, message: error.message, retryable: error.retryable };
}

function summarizeDraft(draft: PostDraft): Record<string, unknown> {
  return {
    characterCount: draft.characterCount,
    contentSha256: hashPost(draft),
    draft: draft.draft,
    ...(draft.sourcePath ? { sourcePath: draft.sourcePath } : {}),
  };
}

function makeLifecycleEvent(name: LifecycleEvent["name"], operation: OperationRecord | undefined, metadata: Record<string, unknown>, tabOrigin?: string): LifecycleEvent {
  return {
    name,
    occurredAt: new Date().toISOString(),
    ...(operation ? { operationId: operation.id, operationKind: operation.kind } : {}),
    ...(tabOrigin ? { tabOrigin } : {}),
    metadata,
  };
}

function lifecycleAudit(failures: LifecycleHookFailure[]): OperationLifecycleAudit | undefined {
  return failures.length ? { afterHookFailures: failures } : undefined;
}

type NewOperation = {
  record: OperationRecord;
  reused: false;
  lifecycleFailures: LifecycleHookFailure[];
};

export class LinkedInManager {
  private readonly defaultTabId?: string;
  private readonly defaultMaxChars: number;
  private readonly lifecycle: LifecycleBus;

  constructor(
    private readonly provider: BrowserProvider,
    private readonly journal: OperationJournal,
    options: ServiceOptions = {},
  ) {
    this.defaultTabId = options.defaultTabId;
    this.defaultMaxChars = options.defaultMaxChars ?? 12_000;
    this.lifecycle = options.lifecycle ?? new LifecycleBus();
  }

  async listTabs(): Promise<BrowserTab[]> {
    return this.provider.listTabs();
  }

  async reviewPage(input: ReviewPageRequest = {}): Promise<PageReview> {
    return this.provider.reviewPage({
      ...(input.tabId ?? this.defaultTabId ? { tabId: input.tabId ?? this.defaultTabId } : {}),
      maxChars: input.maxChars ?? this.defaultMaxChars,
    });
  }

  async downloadPage(input: DownloadPageRequest, confirmation: { confirm: boolean; dryRun: boolean; idempotencyKey?: string }): Promise<OperationOutcome<unknown>> {
    const operation = await this.startOrReuse("download_page", {
      outputPath: input.outputPath,
      ...(input.tabId ?? this.defaultTabId ? { tabId: input.tabId ?? this.defaultTabId } : {}),
      maxChars: input.maxChars ?? this.defaultMaxChars,
    }, confirmation.idempotencyKey);
    if (operation.reused) return operation.outcome;

    if (!confirmation.confirm || confirmation.dryRun) {
      return this.finishPlanned(operation, { action: "download_page", outputPath: input.outputPath });
    }
    try {
      await this.lifecycle.emitBefore(makeLifecycleEvent("content.capture.started", operation.record, { kind: "page_download" }));
      const result = await this.provider.downloadPage({
        ...input,
        ...(input.tabId ?? this.defaultTabId ? { tabId: input.tabId ?? this.defaultTabId } : {}),
        maxChars: input.maxChars ?? this.defaultMaxChars,
      });
      return this.finishSucceeded(operation, result, makeLifecycleEvent("content.capture.verified", operation.record, {
        kind: "page_download",
        bytes: result.bytes,
        sha256: result.sha256,
        truncated: result.review.truncated,
      }, originOf(result.review.url)));
    } catch (error) {
      throw await this.fail(operation.record, error, operation.lifecycleFailures);
    }
  }

  async inspectProfile(tabId?: string): Promise<ProfileSnapshot> {
    return this.provider.inspectProfile({ ...(tabId ?? this.defaultTabId ? { tabId: tabId ?? this.defaultTabId } : {}) });
  }

  async diffProfile(patch: ProfilePatch, tabId?: string): Promise<{ snapshot: ProfileSnapshot; changes: ProfileChange[] }> {
    const snapshot = await this.inspectProfile(tabId);
    return { snapshot, changes: diffProfile(snapshot, patch) };
  }

  previewPost(draft: PostDraft): PostPreview {
    return {
      content: draft.content,
      characterCount: draft.characterCount,
      contentSha256: createHash("sha256").update(draft.content).digest("hex"),
      draft: draft.draft,
      ...(draft.sourcePath ? { sourcePath: draft.sourcePath } : {}),
    };
  }

  async applyProfileChange(change: ProfileChange, confirmation: { confirm: boolean; dryRun: boolean; idempotencyKey?: string; tabId?: string }): Promise<OperationOutcome<unknown>> {
    assertProfileChange(change);
    const operation = await this.startOrReuse("apply_profile_change", { change, ...(confirmation.tabId ? { tabId: confirmation.tabId } : {}) }, confirmation.idempotencyKey);
    if (operation.reused) return operation.outcome;

    if (!confirmation.confirm || confirmation.dryRun) {
      return this.finishPlanned(operation, { action: "apply_profile_change", change });
    }
    try {
      await this.lifecycle.emitBefore(makeLifecycleEvent("mutation.submit.started", operation.record, {
        operation: change.operation,
        field: change.field,
        kind: change.kind,
      }));
      const result = await this.provider.applyProfileChange({ change, operationId: operation.record.id, ...(confirmation.tabId ? { tabId: confirmation.tabId } : {}) });
      return this.finishSucceeded(operation, result, makeLifecycleEvent("mutation.verified", operation.record, {
        operation: change.operation,
        field: change.field,
        kind: change.kind,
        verified: result.verified,
      }));
    } catch (error) {
      throw await this.fail(operation.record, error, operation.lifecycleFailures);
    }
  }

  async publishPost(draft: PostDraft, confirmation: { confirm: boolean; dryRun: boolean; idempotencyKey?: string; tabId?: string }): Promise<OperationOutcome<PublishReceipt>> {
    if (draft.draft) throw new ManagerError("The post is marked Draft and will not be published.", { code: "INVALID_INPUT" });
    const operation = await this.startOrReuse("publish_post", { ...summarizeDraft(draft), ...(confirmation.tabId ? { tabId: confirmation.tabId } : {}) }, confirmation.idempotencyKey);
    if (operation.reused) return operation.outcome as OperationOutcome<PublishReceipt>;

    if (!confirmation.confirm || confirmation.dryRun) {
      return this.finishPlanned<PublishReceipt>(operation, { action: "publish_post", ...summarizeDraft(draft) });
    }
    try {
      await this.lifecycle.emitBefore(makeLifecycleEvent("mutation.submit.started", operation.record, {
        operation: "publish_post",
        characterCount: draft.characterCount,
        contentSha256: hashPost(draft),
      }));
      const result = await this.provider.publishPost({ draft, operationId: operation.record.id, ...(confirmation.tabId ? { tabId: confirmation.tabId } : {}) });
      return this.finishSucceeded(operation, result, makeLifecycleEvent("content.publish.verified", operation.record, {
        characterCount: draft.characterCount,
        contentSha256: result.contentSha256,
        verified: result.verified,
        published: Boolean(result.publishedUrl),
      }, originOf(result.publishedUrl)));
    } catch (error) {
      throw await this.fail(operation.record, error, operation.lifecycleFailures);
    }
  }

  async getOperation(id: string): Promise<OperationRecord> {
    const operation = await this.journal.get(id);
    if (!operation) throw new ManagerError(`Operation '${id}' was not found.`, { code: "OPERATION_NOT_FOUND" });
    return operation;
  }

  async dispose(): Promise<void> {
    await this.provider.dispose?.();
  }

  private async startOrReuse(kind: OperationKind, input: Record<string, unknown>, idempotencyKey?: string): Promise<NewOperation | { reused: true; outcome: OperationOutcome<unknown> }> {
    if (idempotencyKey) {
      const existing = await this.journal.findByIdempotencyKey(idempotencyKey);
      if (existing && (existing.status === "succeeded" || existing.status === "planned")) {
        return {
          reused: true,
          outcome: {
            operationId: existing.id,
            status: existing.status,
            dryRun: existing.status === "planned",
            ...(existing.result === undefined ? {} : { result: existing.result }),
          },
        };
      }
    }
    const record = await this.journal.start(kind, input, idempotencyKey);
    const lifecycleFailures = await this.lifecycle.emitAfter(makeLifecycleEvent("operation.started", record, { kind }));
    return { record, reused: false, lifecycleFailures };
  }

  private async finishPlanned<T = unknown>(operation: NewOperation, preview: Record<string, unknown>): Promise<OperationOutcome<T>> {
    const completionFailures = await this.lifecycle.emitAfter(makeLifecycleEvent("operation.completed", operation.record, { status: "planned" }));
    const record = await this.journal.finish(operation.record.id, "planned", undefined, undefined, lifecycleAudit([...operation.lifecycleFailures, ...completionFailures]));
    return { operationId: record.id, status: "planned", dryRun: true, preview };
  }

  private async finishSucceeded<T>(operation: NewOperation, result: T, verificationEvent: LifecycleEvent): Promise<OperationOutcome<T>> {
    const verificationFailures = await this.lifecycle.emitAfter(verificationEvent);
    const completionFailures = await this.lifecycle.emitAfter(makeLifecycleEvent("operation.completed", operation.record, { status: "succeeded" }, verificationEvent.tabOrigin));
    const record = await this.journal.finish(operation.record.id, "succeeded", result, undefined, lifecycleAudit([...operation.lifecycleFailures, ...verificationFailures, ...completionFailures]));
    return { operationId: record.id, status: "succeeded", dryRun: false, result };
  }

  private async fail(operation: OperationRecord, error: unknown, startedFailures: LifecycleHookFailure[] = []): Promise<never> {
    const managerError = toManagerError(error);
    const failureHooks = await this.lifecycle.emitAfter(makeLifecycleEvent("operation.failed", operation, {
      code: managerError.code,
      retryable: managerError.retryable,
    }));
    await this.journal.finish(operation.id, "failed", undefined, operationError(managerError), lifecycleAudit([...startedFailures, ...failureHooks]));
    throw managerError;
  }
}
