# Agent instructions

Read [CONTEXT.md](./CONTEXT.md) for domain vocabulary and consult [docs/adr](./docs/adr) before changing behavior.

- The distributable plugin lives under `plugins/linkedin-manager/`. Keep the CLI and MCP paths aligned through the shared application service.
- Browser work is limited to rendered, user-visible LinkedIn controls in an already-authenticated visible tab. Do not add private API calls, hidden-state extraction, scraping, or crawling.
- Preserve explicit confirmations, dry-run behavior, idempotency, journaling, pacing profiles, and verification receipts.
- Legacy `linkedin-adjunct` identifiers were removed in v0.4.0; see ADR 0010. Do not reintroduce the old aliases.

## Verification

```bash
pnpm run verify:all
pnpm run build
```
