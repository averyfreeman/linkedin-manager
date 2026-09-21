# LinkedIn ChatGPT Adjunct Plugin

## Goal

Package the existing LinkedIn browser adjunct as a private repo-local OpenAI/Codex marketplace plugin, add a compliant local-stdio and HTTPS-ready Streamable HTTP MCP path, and extend the runtime with typed lifecycle verification hooks and configurable human-paced/manual browser actions.

## Acceptance criteria

- The plugin is scaffolded with the official plugin-creator generator and contains a valid `.codex-plugin/plugin.json`, `.mcp.json`, skill instructions, launcher, and repo-local marketplace entry.
- The stdio and Streamable HTTP MCP entrypoints share the same nine-tool server registration and preserve existing schemas, confirmations, dry-run behavior, idempotency, journaling, and structured errors.
- HTTP mode has health/authentication behavior, safe local defaults, and an explicit guard against exposing the local CDP provider as a public remote service.
- Lifecycle hooks cover operation, capture verification, publish verification, completion, and failure events; pre-action hooks can veto and post-action hooks are best-effort and journal failures.
- CLI and MCP configuration support `off`, `standard`, `cautious`, and `manual` pacing, with deterministic tests and an explicit noninteractive manual-step error.
- ADRs and user documentation describe plugin packaging, transport alignment, lifecycle proposals, pacing, browser boundaries, and no-scraping constraints.
- The final repository is clean, validated, and pushed to the existing `origin/main` remote.

## Verification

Run exactly: `npm run verify:all`
