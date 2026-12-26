export type ManagerErrorCode =
  | "INVALID_INPUT"
  | "SAFETY_CONFIRMATION_REQUIRED"
  | "NO_LINKEDIN_TAB"
  | "AMBIGUOUS_TAB"
  | "AUTHENTICATION_REQUIRED"
  | "UNSUPPORTED_CONTROL"
  | "VERIFICATION_FAILED"
  | "LIMIT_EXCEEDED"
  | "OPERATION_NOT_FOUND"
  | "JOURNAL_FAILURE"
  | "BROWSER_FAILURE"
  | "LIFECYCLE_VETO"
  | "STEP_CONFIRMATION_REQUIRED"
  | "REMOTE_PROVIDER_REQUIRED";

export class ManagerError extends Error {
  readonly code: ManagerErrorCode;
  readonly retryable: boolean;
  readonly exitCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    options: {
      code: ManagerErrorCode;
      retryable?: boolean;
      exitCode?: number;
      details?: Record<string, unknown>;
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = "ManagerError";
    this.code = options.code;
    this.retryable = options.retryable ?? false;
    this.exitCode = options.exitCode ?? exitCodeFor(options.code);
    if (options.details) this.details = options.details;
  }
}

export function exitCodeFor(code: ManagerErrorCode): number {
  if (code === "INVALID_INPUT" || code === "SAFETY_CONFIRMATION_REQUIRED" || code === "LIMIT_EXCEEDED" || code === "LIFECYCLE_VETO" || code === "STEP_CONFIRMATION_REQUIRED") return 2;
  if (code === "NO_LINKEDIN_TAB" || code === "AMBIGUOUS_TAB" || code === "AUTHENTICATION_REQUIRED" || code === "BROWSER_FAILURE" || code === "REMOTE_PROVIDER_REQUIRED") return 3;
  if (code === "UNSUPPORTED_CONTROL" || code === "VERIFICATION_FAILED") return 4;
  if (code === "JOURNAL_FAILURE" || code === "OPERATION_NOT_FOUND") return 5;
  return 1;
}

export function toManagerError(error: unknown): ManagerError {
  if (error instanceof ManagerError) return error;
  if (error instanceof Error) {
    return new ManagerError(error.message, { code: "BROWSER_FAILURE", retryable: true, cause: error });
  }
  return new ManagerError(String(error), { code: "BROWSER_FAILURE", retryable: true });
}
