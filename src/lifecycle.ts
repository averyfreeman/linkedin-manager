import { AdjunctError } from "./errors.js";
import type { LifecycleHookFailure, OperationKind } from "./types.js";

export type LifecycleEventName =
  | "operation.started"
  | "content.capture.started"
  | "content.capture.verified"
  | "mutation.submit.started"
  | "mutation.verified"
  | "content.publish.verified"
  | "operation.completed"
  | "operation.failed";

export interface LifecycleEvent {
  name: LifecycleEventName;
  occurredAt: string;
  operationId?: string;
  operationKind?: OperationKind;
  tabOrigin?: string;
  metadata: Record<string, unknown>;
}

export interface LifecycleHook {
  before?(event: LifecycleEvent): void | Promise<void>;
  after?(event: LifecycleEvent): void | Promise<void>;
}

export interface LifecycleHookRegistration {
  name: string;
  hook: LifecycleHook;
}

export function originOf(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).origin;
  } catch {
    return undefined;
  }
}

export class LifecycleBus {
  private readonly registrations: LifecycleHookRegistration[];

  constructor(registrations: LifecycleHookRegistration[] = []) {
    this.registrations = [...registrations];
  }

  async emitBefore(event: LifecycleEvent): Promise<void> {
    for (const registration of this.registrations) {
      if (!registration.hook.before) continue;
      try {
        await registration.hook.before(event);
      } catch (error) {
        if (error instanceof AdjunctError && error.code === "LIFECYCLE_VETO") throw error;
        throw new AdjunctError(`Lifecycle hook '${registration.name}' vetoed ${event.name}.`, {
          code: "LIFECYCLE_VETO",
          details: { hook: registration.name, event: event.name },
          cause: error,
        });
      }
    }
  }

  async emitAfter(event: LifecycleEvent): Promise<LifecycleHookFailure[]> {
    const failures: LifecycleHookFailure[] = [];
    for (const registration of this.registrations) {
      if (!registration.hook.after) continue;
      try {
        await registration.hook.after(event);
      } catch (error) {
        failures.push({
          hook: registration.name,
          event: event.name,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return failures;
  }
}
