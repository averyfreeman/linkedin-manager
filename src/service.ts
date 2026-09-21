import { createHash } from "node:crypto";
import { AdjunctError, toAdjunctError } from "./errors.js";
import { hashPost } from "./post.js";
import { assertProfileChange, diffProfile } from "./profile.js";
import type { OperationJournal } from "./journal.js";
import type {
  BrowserProvider,
  BrowserTab,
  DownloadPageRequest,
  OperationError,
  OperationKind,
  OperationOutcome,
  OperationRecord,
  PageReview,
  PostDraft,
  ProfileChange,
  ProfilePatch,
  ProfileSnapshot,
  PublishReceipt,
  ReviewPageRequest,
} from "./types.js";

export interface ServiceOptions {
  defaultTabId?: string;
  defaultMaxChars?: number;
}

export interface PostPreview {
  content: string;
  characterCount: number;
  contentSha256: string;
  draft: boolean;
  sourcePath?: string;
}

function operationError(error: AdjunctError): OperationError {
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

export class LinkedInAdjunct {
  private readonly defaultTabId?: string;
  private readonly defaultMaxChars: number;

  constructor(
    private readonly provider: BrowserProvider,
    private readonly journal: OperationJournal,
    options: ServiceOptions = {},
  ) {
    this.defaultTabId = options.defaultTabId;
    this.defaultMaxChars = options.defaultMaxChars ?? 12_000;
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
      const record = await this.journal.finish(operation.record.id, "planned", undefined, undefined);
      return { operationId: record.id, status: "planned", dryRun: true, preview: { action: "download_page", outputPath: input.outputPath } };
    }
    try {
      const result = await this.provider.downloadPage({
        ...input,
        ...(input.tabId ?? this.defaultTabId ? { tabId: input.tabId ?? this.defaultTabId } : {}),
        maxChars: input.maxChars ?? this.defaultMaxChars,
      });
      const record = await this.journal.finish(operation.record.id, "succeeded", result);
      return { operationId: record.id, status: "succeeded", dryRun: false, result };
    } catch (error) {
      throw await this.fail(operation.record, error);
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
      const record = await this.journal.finish(operation.record.id, "planned");
      return { operationId: record.id, status: "planned", dryRun: true, preview: { action: "apply_profile_change", change } };
    }
    try {
      const result = await this.provider.applyProfileChange({ change, operationId: operation.record.id, ...(confirmation.tabId ? { tabId: confirmation.tabId } : {}) });
      const record = await this.journal.finish(operation.record.id, "succeeded", result);
      return { operationId: record.id, status: "succeeded", dryRun: false, result };
    } catch (error) {
      throw await this.fail(operation.record, error);
    }
  }

  async publishPost(draft: PostDraft, confirmation: { confirm: boolean; dryRun: boolean; idempotencyKey?: string; tabId?: string }): Promise<OperationOutcome<PublishReceipt>> {
    if (draft.draft) throw new AdjunctError("The post is marked Draft and will not be published.", { code: "INVALID_INPUT" });
    const operation = await this.startOrReuse("publish_post", { ...summarizeDraft(draft), ...(confirmation.tabId ? { tabId: confirmation.tabId } : {}) }, confirmation.idempotencyKey);
    if (operation.reused) return operation.outcome as OperationOutcome<PublishReceipt>;

    if (!confirmation.confirm || confirmation.dryRun) {
      const record = await this.journal.finish(operation.record.id, "planned");
      return { operationId: record.id, status: "planned", dryRun: true, preview: { action: "publish_post", ...summarizeDraft(draft) } };
    }
    try {
      const result = await this.provider.publishPost({ draft, operationId: operation.record.id, ...(confirmation.tabId ? { tabId: confirmation.tabId } : {}) });
      const record = await this.journal.finish(operation.record.id, "succeeded", result);
      return { operationId: record.id, status: "succeeded", dryRun: false, result };
    } catch (error) {
      throw await this.fail(operation.record, error);
    }
  }

  async getOperation(id: string): Promise<OperationRecord> {
    const operation = await this.journal.get(id);
    if (!operation) throw new AdjunctError(`Operation '${id}' was not found.`, { code: "OPERATION_NOT_FOUND" });
    return operation;
  }

  private async startOrReuse(kind: OperationKind, input: Record<string, unknown>, idempotencyKey?: string): Promise<{ record: OperationRecord; reused: false } | { reused: true; outcome: OperationOutcome<unknown> }> {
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
    return { record: await this.journal.start(kind, input, idempotencyKey), reused: false };
  }

  private async fail(operation: OperationRecord, error: unknown): Promise<never> {
    const adjunctError = toAdjunctError(error);
    await this.journal.finish(operation.id, "failed", undefined, operationError(adjunctError));
    throw adjunctError;
  }
}
