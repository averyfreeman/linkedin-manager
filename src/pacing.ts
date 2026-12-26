import { ManagerError } from "./errors.js";

export type PacingProfile = "off" | "standard" | "cautious" | "manual";
export type PacingAction = "inspect" | "navigate" | "click" | "fill" | "submit";

interface TimingRange {
  min: number;
  max: number;
}

interface PacingTimings {
  action: TimingRange;
  navigation: TimingRange;
  submit: TimingRange;
}

const PROFILE_TIMINGS: Record<PacingProfile, PacingTimings> = {
  off: {
    action: { min: 0, max: 0 },
    navigation: { min: 0, max: 0 },
    submit: { min: 0, max: 0 },
  },
  standard: {
    action: { min: 400, max: 1_200 },
    navigation: { min: 1_000, max: 2_500 },
    submit: { min: 2_000, max: 5_000 },
  },
  cautious: {
    action: { min: 1_200, max: 3_000 },
    navigation: { min: 2_500, max: 5_000 },
    submit: { min: 5_000, max: 10_000 },
  },
  manual: {
    action: { min: 0, max: 0 },
    navigation: { min: 0, max: 0 },
    submit: { min: 0, max: 0 },
  },
};

export interface PacingPolicyOptions {
  profile?: PacingProfile;
  minActionDelayMs?: number;
  maxActionDelayMs?: number;
  sleep?: (milliseconds: number) => Promise<void>;
  random?: () => number;
  onManualStep?: (action: PacingAction) => void | Promise<void>;
}

function assertDelay(value: number | undefined, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isFinite(value) || value < 0 || value > 120_000) {
    throw new ManagerError(`${label} must be between 0 and 120000 milliseconds.`, { code: "INVALID_INPUT" });
  }
  return Math.floor(value);
}

export function parsePacingProfile(value: string | undefined): PacingProfile {
  const profile = value ?? "standard";
  if (profile !== "off" && profile !== "standard" && profile !== "cautious" && profile !== "manual") {
    throw new ManagerError(`Unknown pacing profile '${profile}'.`, { code: "INVALID_INPUT" });
  }
  return profile;
}

export function pacingFromEnvironment(env: NodeJS.ProcessEnv = process.env): PacingPolicy {
  return new PacingPolicy({
    profile: parsePacingProfile(env.LINKEDIN_PACING_PROFILE),
    ...(env.LINKEDIN_PACING_MIN_MS === undefined ? {} : { minActionDelayMs: Number(env.LINKEDIN_PACING_MIN_MS) }),
    ...(env.LINKEDIN_PACING_MAX_MS === undefined ? {} : { maxActionDelayMs: Number(env.LINKEDIN_PACING_MAX_MS) }),
  });
}

export class PacingPolicy {
  readonly profile: PacingProfile;
  private readonly timings: PacingTimings;
  private readonly sleepFn: (milliseconds: number) => Promise<void>;
  private readonly randomFn: () => number;
  private readonly onManualStep?: (action: PacingAction) => void | Promise<void>;

  constructor(options: PacingPolicyOptions = {}) {
    this.profile = options.profile ?? "standard";
    const base = PROFILE_TIMINGS[this.profile];
    const min = assertDelay(options.minActionDelayMs, "minActionDelayMs") ?? base.action.min;
    const max = assertDelay(options.maxActionDelayMs, "maxActionDelayMs") ?? base.action.max;
    if (min > max) throw new ManagerError("minActionDelayMs cannot exceed maxActionDelayMs.", { code: "INVALID_INPUT" });
    this.timings = { ...base, action: { min, max } };
    this.sleepFn = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
    this.randomFn = options.random ?? Math.random;
    this.onManualStep = options.onManualStep;
  }

  async wait(action: PacingAction): Promise<void> {
    if (this.profile === "manual") {
      if (!this.onManualStep) {
        throw new ManagerError(`Manual pacing requires explicit continuation before '${action}'.`, { code: "STEP_CONFIRMATION_REQUIRED" });
      }
      await this.onManualStep(action);
      return;
    }
    const range = action === "navigate" ? this.timings.navigation : action === "submit" ? this.timings.submit : this.timings.action;
    const span = range.max - range.min;
    const random = Math.min(Math.max(this.randomFn(), 0), 0.999999);
    const delay = Math.floor(range.min + (span * random));
    if (delay > 0) await this.sleepFn(delay);
  }
}
