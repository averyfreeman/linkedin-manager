---
status: accepted
---

# Gate mutations with previews and journal every attempt

Profile edits, local downloads, and post publication default to dry-run. A caller must explicitly confirm a mutation; profile application selects exactly one change. Each mutation receives an operation ID, records its status, and returns a verification receipt or actionable failure. Stable idempotency keys are accepted at the application boundary so automation can reason about ambiguous retries.

## Consequences

Interactive use has one extra confirmation step, and cron callers must opt into `--yes`, but a timeout or UI change is less likely to become a silent duplicate or unreviewed account change.

