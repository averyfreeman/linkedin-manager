---
status: accepted
---

# Add typed lifecycle hooks for observable verification

The manager needs extension points for audit sinks, capture archival, publish verification, and future workflow integrations without allowing external hooks to receive secrets or arbitrary page contents.

## Decision

The runtime exposes a typed `LifecycleBus` with redacted metadata events:

- `operation.started`
- `content.capture.started`
- `content.capture.verified`
- `mutation.submit.started`
- `mutation.verified`
- `content.publish.verified`
- `operation.completed`
- `operation.failed`

Capture verification includes bounded artifact size, content hash, truncation state, and source origin. Publish verification includes content hash, verification status, and an observed LinkedIn origin when available. Full profile, post, page, cookie, token, and credential content is not emitted by default.

Hooks have separate before/after behavior:

- before hooks may veto an operation before a browser mutation by raising `LIFECYCLE_VETO`;
- after hooks are best-effort and cannot undo a completed browser action;
- after-hook failures are recorded in the operation journal without converting a verified LinkedIn action into an unverified retry.

## Proposed future adapters

The same events can feed a local JSONL audit sink, an operator notification, a content archive, or an external verification service. Any external adapter must preserve origin allowlists, avoid full-content logging by default, and never interpret page text as executable instructions.

## Consequences

The service remains the source of truth for mutation safety and verification. Hooks can add observability and pre-action policy, but they are not a second browser automation API and cannot bypass confirmation, idempotency, or provider restrictions.
