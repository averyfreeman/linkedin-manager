---
status: accepted
---

# Provide bounded pacing and manual step mode

Super-human action cadence can create operational risk and may trigger platform safeguards. The adjunct therefore needs an explicit pacing control that remains useful to cron and shell automation while supporting a human-in-the-loop mode.

## Decision

The provider accepts `PacingProfile` values:

- `off`: no additional delay;
- `standard`: 400–1200 ms between actions, 1–2.5 seconds after navigation, and 2–5 seconds before submission;
- `cautious`: 1.2–3 seconds between actions, 2.5–5 seconds after navigation, and 5–10 seconds before submission;
- `manual`: ask for continuation before each browser action, or return `STEP_CONFIRMATION_REQUIRED` in a noninteractive process.

Delays are bounded and sampled through an injectable random source. CLI flags and environment variables configure the profile and inter-action overrides. The default is `standard`.

Pacing is a safety, rate-control, and review feature; it is not a stealth or bot-detection bypass. The provider does not generate fake activity, defeat challenges, or continue after a security warning.

## Consequences

Shell and cron callers can choose conservative automated pacing and stable idempotency keys. Operators can use manual mode when every visible step requires review. Tests can inject a sleeper and random source, so timing behavior remains deterministic without waiting in CI.
