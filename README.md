# LinkedIn Management (`linkedin-manager`)

![LinkedIn Management hero](assets/hero.png)

Safety-gated, local CLI and stdio MCP tooling (`v0.4.0`) for user-approved LinkedIn work through an already-authenticated visible browser tab, built for **Hermes Agent**, **Pi Coder (`pi`)**, **OpenAI Codex CLI (`codex`)**, and **Antigravity CLI (`agy`)**.

## Supported Harnesses

| Priority | Harness | Installation |
| :--- | :--- | :--- |
| **1** | **Hermes Agent** | Symlink `~/.hermes/plugins/linkedin-manager -> $HOME/.agents/plugins/linkedin-manager/plugins/linkedin-manager` and run `hermes plugins enable linkedin-manager` (native Agent Plugins v1 `plugin.json` + `mcp.json`) |
| **2** | **Pi Coder (`pi`)** | `pi install $HOME/.agents/plugins/linkedin-manager/plugins/linkedin-manager` + `pi mcp add linkedin-manager --cwd "$HOME/.agents/plugins/linkedin-manager/plugins/linkedin-manager" -- bash "$HOME/.agents/plugins/linkedin-manager/plugins/linkedin-manager/scripts/launch-local-mcp"` |
| **3** | **Codex CLI (`codex`)** | Register via [Governor](https://github.com/averyfreeman/plugin-governor) or `codex plugin marketplace add` |
| **4** | **Antigravity CLI (`agy`)** | Symlink `~/.gemini/config/plugins/linkedin-manager -> $HOME/.agents/plugins/linkedin-manager/plugins/linkedin-manager` and run `agy plugin enable linkedin-manager` |

Released under the [MIT License](LICENSE) (Copyright (c) 2026 Avery Freeman).

## Breaking changes in v0.4.0

All legacy `linkedin-adjunct` / `linkedin-chatgpt-adjunct` aliases were removed; see [ADR 0010](docs/adr/0010-rename-linkedin-adjunct-to-linkedin-manager.md). Update callers before upgrading:

| Old | New |
| :--- | :--- |
| `linkedin-adjunct`, `linkedin-adjunct-mcp`, `linkedin-adjunct-mcp-http` bins | `linkedin-manager`, `linkedin-manager-mcp`, `linkedin-manager-mcp-http` |
| MCP servers `linkedin-adjunct-local`, `linkedin-adjunct-https` | `linkedin-manager-local`, `linkedin-manager-https` |
| `LINKEDIN_ADJUNCT_*` environment variables | `LINKEDIN_MANAGER_*` |
| Default state directory `.linkedin-adjunct/` | `.linkedin-manager/` |
| Skill `linkedin-adjunct` | Skill `linkedin-manager` |

Existing journal files under the old state directory are not migrated automatically.

## What this is

- A TypeScript CLI for shell scripts, cron, CI, and local operators.
- A stdio MCP server exposing intent-level LinkedIn tools to a local MCP client.
- A browser-provider boundary that currently includes a Playwright/CDP adapter and an in-memory adapter for tests.
- A safety-first operation journal with dry-run results, explicit confirmation, idempotency keys, and verification receipts.
- A profile patch/diff model that makes one reviewed change explicit instead of silently applying a whole document.
- A private repo-local OpenAI/Codex marketplace plugin with a local stdio MCP configuration and agent operating skill.
- Typed lifecycle events for capture/publish verification and bounded `off`, `standard`, `cautious`, and `manual` pacing profiles.

## What this is not

- It is not a LinkedIn API client, scraper, crawler, or private-endpoint wrapper.
- It does not bypass login challenges, CAPTCHA, consent prompts, rate limits, or account protections.
- It does not claim that a third-party MCP server can program the ChatGPT Chrome extension directly. The extension supplies browser-session context to ChatGPT; this local manager connects to the same Chrome session only when the user has explicitly enabled a local CDP endpoint.
- It does not store cookies, passwords, browser profiles, access tokens, or credentials.

## Current support boundary

The implementation is intentionally scoped to an authenticated LinkedIn session and the user-visible page surface:

- list connected tabs and identify visible LinkedIn tabs;
- review bounded visible page text and links;
- download a bounded visible-page artifact to an explicit local path;
- inspect the authenticated member profile;
- diff a Markdown profile patch;
- preview and apply one selected profile change with verification;
- parse, preview, and publish a Markdown post with verification;
- retrieve operation records for automation and auditability.

The CDP adapter uses rendered DOM text, accessible labels, semantic controls, and bounded selectors. It does not call LinkedIn's private network interfaces or read hidden application state. LinkedIn changes its UI frequently, so an unsupported or ambiguous control is a hard failure rather than an invitation to guess.

## Setup

Use a dedicated Chrome profile and explicitly opt into a local debugging port:

```sh
/Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome \\
  --remote-debugging-port=9222 \\
  --user-data-dir=/tmp/linkedin-manager-chrome
```

Sign in to LinkedIn in that profile, leave the intended LinkedIn tab open, then install the project:

```sh
pnpm install
pnpm run build
```

The project uses `playwright-core`, so it connects to an already-running Chrome and does not download a second browser.

## CLI examples

All commands are available through `pnpm run dev -- ...` during development or `dist/cli.js` after building. Add `--json` for machine-readable output.

```sh
# Discover the browser tabs the local provider can see.
pnpm run dev -- session tabs --json

# Review the current visible LinkedIn page without mutating it.
pnpm run dev -- page review --max-chars 12000

# Export a bounded review artifact after an explicit confirmation.
pnpm run dev -- page download --output ./downloads/linkedin-page.txt --yes

# Capture the member profile.
pnpm run dev -- profile inspect --format json --output ./profile.json
pnpm run dev -- profile inspect --format markdown --output ./profile.md

# Compare a patch before applying anything.
pnpm run dev -- profile diff --file ./examples/profile-patch.md --json

# Apply exactly one selected change. Without --yes this remains a dry-run.
pnpm run dev -- profile apply --file ./examples/profile-patch.md --field headline --yes

# Preview and publish a post. Publishing requires --yes.
pnpm run dev -- post preview --file ./examples/post.md
pnpm run dev -- post publish --file ./examples/post.md --yes

# Inspect a recorded operation.
pnpm run dev -- operation show OPERATION_ID --json
```

Global options include `--debug-port`, `--tab-id`, `--json`, `--yes`, `--dry-run`, and `--journal`. See [the automation guide](./docs/automation.md) for cron-safe patterns and exit codes.

Pacing is configured with `--pacing off|standard|cautious|manual` or `LINKEDIN_PACING_PROFILE`. Manual mode prompts in an interactive terminal and returns `STEP_CONFIRMATION_REQUIRED` to noninteractive callers.

## MCP server

Build and run the local stdio server:

```sh
pnpm run build
pnpm run mcp
```

Configure the local MCP client using an absolute path; a generic configuration shape is provided in [`config/mcp.local.example.json`](./config/mcp.local.example.json). ChatGPT Desktop configuration and browser-session limitations are documented in [`docs/chatgpt-desktop.md`](./docs/chatgpt-desktop.md).

The generated plugin is in [`plugins/linkedin-manager`](./plugins/linkedin-manager), with a repo-local private marketplace at [`.agents/plugins/marketplace.json`](./.agents/plugins/marketplace.json). Register that marketplace with the Codex plugin UI or CLI, then install `linkedin-manager` after building the repository. The plugin intentionally advertises local stdio, because that is the transport that can safely reach the user-owned CDP session.

For an operator-managed deployment, run `pnpm run build && pnpm run mcp:http`. It serves Streamable HTTP at `/mcp` and health at `/healthz`. Keep it loopback-only unless `MCP_AUTH_TOKEN`, TLS certificates, and an explicit remote browser provider are configured. See [`config/mcp.https.example.json`](./config/mcp.https.example.json).

The tools are intentionally intent-level rather than raw browser primitives:

| Tool | Purpose | Mutation gate |
| --- | --- | --- |
| `list_linkedin_tabs` | Discover the visible tabs available to the local provider | None |
| `review_linkedin_page` | Return bounded visible text and links | None |
| `download_linkedin_page` | Save a bounded review artifact | `confirm: true` |
| `inspect_linkedin_profile` | Capture the authenticated profile | None |
| `diff_linkedin_profile` | Compare a patch with the live profile | None |
| `apply_linkedin_profile_change` | Apply and verify one selected change | `confirm: true` |
| `preview_linkedin_post` | Parse and validate a post | None |
| `publish_linkedin_post` | Publish and verify one post | `confirm: true` |
| `get_linkedin_operation` | Read a journaled operation | None |

Each mutating tool supports a dry-run path. The server returns human-readable text as well as stable operation identifiers; failures are structured and do not crash the server.

## Development

```sh
pnpm test
pnpm run typecheck
pnpm run build
pnpm run schema:check
pnpm run verify:all
```

The tests use an in-memory browser provider. No test needs a live LinkedIn account, a browser cookie, or network access.

## Architecture and decisions

- [Domain glossary](./CONTEXT.md)
- [Architecture notes](./docs/architecture.md)
- [ADR index](./docs/adr/)
- [CLI and cron automation](./docs/automation.md)
- [ChatGPT Desktop/MCP integration](./docs/chatgpt-desktop.md)
- [Threat model and operating boundary](./docs/threat-model.md)
