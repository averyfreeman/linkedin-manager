export type AdjunctErrorCode =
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

export class AdjunctError extends Error {
  readonly code: AdjunctErrorCode;
  readonly retryable: boolean;
  readonly exitCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    options: {
      code: AdjunctErrorCode;
      retryable?: boolean;
      exitCode?: number;
      details?: Record<string, unknown>;
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = "AdjunctError";
    this.code = options.code;
    this.retryable = options.retryable ?? false;
    this.exitCode = options.exitCode ?? exitCodeFor(options.code);
    if (options.details) this.details = options.details;
  }
}

export function exitCodeFor(code: AdjunctErrorCode): number {
  if (code === "INVALID_INPUT" || code === "SAFETY_CONFIRMATION_REQUIRED" || code === "LIMIT_EXCEEDED" || code === "LIFECYCLE_VETO" || code === "STEP_CONFIRMATION_REQUIRED") return 2;
  if (code === "NO_LINKEDIN_TAB" || code === "AMBIGUOUS_TAB" || code === "AUTHENTICATION_REQUIRED" || code === "BROWSER_FAILURE" || code === "REMOTE_PROVIDER_REQUIRED") return 3;
  if (code === "UNSUPPORTED_CONTROL" || code === "VERIFICATION_FAILED") return 4;
  if (code === "JOURNAL_FAILURE" || code === "OPERATION_NOT_FOUND") return 5;
  return 1;
}

export function toAdjunctError(error: unknown): AdjunctError {
  if (error instanceof AdjunctError) return error;
  if (error instanceof Error) {
    return new AdjunctError(error.message, { code: "BROWSER_FAILURE", retryable: true, cause: error });
  }
  return new AdjunctError(String(error), { code: "BROWSER_FAILURE", retryable: true });
}
