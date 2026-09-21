export type ProfileScalarField = "headline" | "about" | "location" | "vanityName";
export type ProfileCollectionKind = "experience" | "education" | "project" | "skill" | "certification";

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  active: boolean;
  isLinkedIn: boolean;
}

export interface PageReview {
  capturedAt: string;
  tab: BrowserTab;
  title: string;
  url: string;
  text: string;
  links: Array<{ text: string; url: string }>;
  truncated: boolean;
}

export interface DownloadArtifact {
  capturedAt: string;
  outputPath: string;
  bytes: number;
  sha256: string;
  contentType: "text/plain";
  review: PageReview;
}

export interface ProfileEntry {
  id?: string;
  fields: Record<string, string>;
}

export interface ProfileSection {
  heading: string;
  text: string;
}

export interface ProfileSnapshot {
  capturedAt: string;
  profileUrl: string;
  fields: Partial<Record<ProfileScalarField, string>>;
  collections: Partial<Record<ProfileCollectionKind, ProfileEntry[]>>;
  sections: ProfileSection[];
}

export interface ProfilePatch {
  profile: string;
  set: Partial<Record<ProfileScalarField, string>>;
  add: Array<ProfileEntry & { kind: ProfileCollectionKind }>;
  remove: Array<{ kind: ProfileCollectionKind; id: string }>;
}

export interface ProfileChange {
  operation: "update" | "add" | "remove";
  field?: ProfileScalarField;
  kind?: ProfileCollectionKind;
  id?: string;
  before?: string;
  after?: string;
  fields?: Record<string, string>;
}

export interface PostDraft {
  content: string;
  characterCount: number;
  metadata: Record<string, unknown>;
  draft: boolean;
  sourcePath?: string;
}

export interface ProfileApplyReceipt {
  change: ProfileChange;
  verified: boolean;
  observed?: string;
}

export interface PublishReceipt {
  verified: boolean;
  contentSha256: string;
  publishedUrl?: string;
}

export interface ReviewPageRequest {
  tabId?: string;
  maxChars?: number;
}

export interface DownloadPageRequest extends ReviewPageRequest {
  outputPath: string;
}

export interface InspectProfileRequest {
  tabId?: string;
}

export interface ApplyProfileRequest {
  change: ProfileChange;
  operationId: string;
  tabId?: string;
}

export interface PublishPostRequest {
  draft: PostDraft;
  operationId: string;
  tabId?: string;
}

export interface BrowserProvider {
  listTabs(): Promise<BrowserTab[]>;
  reviewPage(input: ReviewPageRequest): Promise<PageReview>;
  downloadPage(input: DownloadPageRequest): Promise<DownloadArtifact>;
  inspectProfile(input: InspectProfileRequest): Promise<ProfileSnapshot>;
  applyProfileChange(input: ApplyProfileRequest): Promise<ProfileApplyReceipt>;
  publishPost(input: PublishPostRequest): Promise<PublishReceipt>;
  dispose?(): Promise<void>;
}

export type OperationKind = "download_page" | "apply_profile_change" | "publish_post";
export type OperationStatus = "planned" | "running" | "succeeded" | "failed";

export interface OperationError {
  code: string;
  message: string;
  retryable: boolean;
}

export interface LifecycleHookFailure {
  hook: string;
  event: string;
  message: string;
}

export interface OperationLifecycleAudit {
  afterHookFailures: LifecycleHookFailure[];
}

export interface OperationRecord {
  id: string;
  kind: OperationKind;
  status: OperationStatus;
  startedAt: string;
  finishedAt?: string;
  idempotencyKey?: string;
  input: Record<string, unknown>;
  result?: unknown;
  error?: OperationError;
  lifecycle?: OperationLifecycleAudit;
}

export interface OperationOutcome<T> {
  operationId: string;
  status: Exclude<OperationStatus, "running">;
  dryRun: boolean;
  result?: T;
  preview?: Record<string, unknown>;
}
