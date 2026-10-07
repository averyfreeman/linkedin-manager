# Architecture

## Boundary map

```text
Codex plugin ───────┐
CLI ────────────────┼── Application service ─── Operation journal
stdio MCP server ──┤             │                  │
HTTP MCP server ───┘             ├── Lifecycle bus ─┘
                                 ▼
                         Browser provider interface
                                 │
                    ┌────────────┴────────────┐
                    │                         │
              Chrome/CDP                 In-memory
          user-visible controls          deterministic tests
```

The CLI and MCP server do not contain separate LinkedIn behavior. Both call the same application service, which makes automation and conversational use share validation, dry-run behavior, operation records, and verification rules.

## Provider contract

The provider exposes intent-level operations: list tabs, review a visible page, download a bounded review artifact, inspect the member profile, apply one profile change, and publish one post. The MCP layer also exposes profile diffing, post preview, and operation lookup through the shared service. The provider does not expose arbitrary JavaScript execution, arbitrary navigation, network interception, cookies, or raw click/type primitives.

The CDP implementation attaches to a user-owned Chrome instance, selects an existing LinkedIn tab, and interacts with rendered page controls. The in-memory implementation is the test seam. A future browser handoff integration can implement the same provider contract only if ChatGPT or the browser extension exposes a supported API; the project will not infer one from private behavior.

## Current MCP and CLI surface

The stdio MCP server registers nine tools:

| Tool | Current behavior |
| --- | --- |
| `list_linkedin_tabs` | Identify open tabs and which ones are LinkedIn pages. |
| `review_linkedin_page` | Read bounded visible text and same-site links from a selected tab. |
| `download_linkedin_page` | Save a bounded visible-page review to an explicit local path after confirmation. |
| `inspect_linkedin_profile` | Capture a timestamped profile snapshot from the authenticated member profile. |
| `diff_linkedin_profile` | Compare a Markdown patch to the current snapshot and return reviewable changes. |
| `apply_linkedin_profile_change` | Apply and verify one selected profile update, addition, or removal. |
| `preview_linkedin_post` | Parse and validate a Markdown post and return its content hash and preview. |
| `publish_linkedin_post` | Submit one reviewed post through the visible composer and verify publication. |
| `get_linkedin_operation` | Retrieve a journaled operation after completion or an ambiguous result. |

The CLI mirrors these operations under `session` (`tabs`, `status`), `page` (`review`, `download`), `profile` (`inspect`, `diff`, `apply`), `post` (`preview`, `publish`), and `operation` (`show`). The MCP and CLI remain front doors to the same application service.

## Current profile coverage

The profile model currently recognizes these scalar fields and collection kinds:

| Profile data | Modeled operations |
| --- | --- |
| Headline, About, location, public profile URL (`vanityName`) | Update one scalar value. |
| Experience, education, projects, skills, certifications/licenses | Add or remove an entry. |

There is no operation for editing an existing collection entry or reordering entries. Additions use a generic string field map rather than section-specific schemas. Profile inspection extracts visible entry text and preserves other visible sections as text; those unmodeled sections are not editable through the current profile patch. When LinkedIn does not expose a collection entry’s `data-urn`, inspection can emit a positional fallback ID, while the removal adapter locates entries by `data-urn`; that fallback ID may therefore not be actionable.

The implementation is scoped to the authenticated member’s own profile and selected visible tab. It uses rendered LinkedIn controls and fails closed when a required control is missing or ambiguous. This inventory describes the current code/schema surface, not a fresh LinkedIn UI compatibility test; LinkedIn can change its rendered controls.

LinkedIn’s own help describes editable introduction fields, skills, experience, Featured content, and additional sections. Those platform capabilities are a reference for possible roadmap work, not a claim that this adjunct already supports them: [introduction](https://www.linkedin.com/help/linkedin/answer/a548203), [skills](https://www.linkedin.com/help/linkedin/answer/a549047/adding-and-removing-skills-on-your-profile?lang=en), [experience](https://www.linkedin.com/help/recruiter/answer/a593695/manage-your-experience-section?lang=en), [Featured](https://www.linkedin.com/help/linkedin/answer/a553419), and [profile sections](https://www.linkedin.com/help/linkedin/answer/a540837/add-sections-to-your-profile).

## Plugin and transport boundary

The source repository contains a development marketplace at `.agents/plugins/marketplace.json`; that entry points to the plugin directory in this checkout and uses its repository-relative launcher. The user-level stable marketplace is separate: it selects an immutable package under `$CODEX_HOME/plugins/local-releases/<plugin>/<version>/`. The release pipeline and its configuration live outside this repository under `$CODEX_HOME/plugins/release-pipeline/`.

The local publisher builds from a temporary Git snapshot, runs the LinkedIn package verification and build steps, then packages the plugin manifest, MCP config, skill, launcher, compiled `dist`, package manifests, and production dependencies. It records source provenance in `SOURCE.json` and file hashes in `SHA256SUMS`. Preview packages may include tracked and non-ignored untracked source changes and install under a separate development plugin name. Stable promotion requires a clean checkout whose `HEAD` matches a `vX.Y.Z` tag; release directories are immutable. The package step excludes repository-level `docs/` and `TODO.md`, so documentation-only changes do not require publishing or reinstalling the plugin.

The plugin contributes agent instructions and a local stdio MCP configuration. The packaged launcher resolves `dist/mcp.js` relative to the immutable package, so the installed plugin does not depend on the source checkout path. The HTTP entrypoint reuses the same `createMcpServer` registration and service object, so transport choice cannot change tool semantics.

The plugin manifest currently configures stdio. Streamable HTTP is an optional executable entrypoint with `/mcp` and `/healthz`; it is not enabled by that manifest. HTTP is stateless at the MCP transport layer. The operation journal supplies durable local state, while a future remote deployment must supply a browser provider that is safe to run outside the user’s desktop. Non-loopback HTTP requires bearer authentication, TLS, and an explicit remote provider; exposing the local CDP provider remotely is refused.

## Lifecycle and pacing seams

`LifecycleBus` emits redacted before/after events around capture, mutation, verification, completion, and failure. Before hooks may veto; after hooks are best-effort and their failures are journaled. `PacingPolicy` sits at the rendered-browser action boundary, where it can delay navigation, click, fill, and submit operations or require manual continuation.

Mutations require explicit confirmation with `dry_run` disabled. Profile application selects exactly one change per operation. Stable idempotency keys and operation records support recovery after ambiguous timeouts. Pacing supports `off`, `standard`, `cautious`, and interactive `manual` modes; pacing is for human review and rate control, not challenge bypass.

## Data flow

1. The caller supplies a path or structured request.
2. The application validates the request and produces a bounded preview.
3. Reads call the provider and return observable page state.
4. Mutations create an operation record, require explicit confirmation, perform one intent-level action, and verify the resulting visible state.
5. The journal records success or failure without storing secrets or full page dumps.

## Failure policy

Ambiguous tabs, missing semantic controls, authentication challenges, unsupported profile sections, limit violations, and failed verification are hard failures. The provider never falls back to private endpoints or broad scraping when a visible control cannot be found.
