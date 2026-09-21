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

The provider exposes intent-level operations: list tabs, review a visible page, download a bounded review artifact, inspect the member profile, apply one profile change, and publish one post. It does not expose arbitrary JavaScript execution, arbitrary navigation, network interception, cookies, or raw click/type primitives.

The CDP implementation attaches to a user-owned Chrome instance, selects an existing LinkedIn tab, and interacts with rendered page controls. The in-memory implementation is the test seam. A future browser handoff integration can implement the same provider contract only if ChatGPT or the browser extension exposes a supported API; the project will not infer one from private behavior.

## Plugin and transport boundary

The plugin contributes agent instructions and a local stdio MCP configuration. It launches the already-built server through a repository-relative wrapper and does not contain a second LinkedIn implementation. The HTTP entrypoint reuses the same `createMcpServer` registration and service object, so transport choice cannot change tool semantics.

HTTP is stateless at the MCP transport layer. The operation journal supplies durable local state, while a future remote deployment must supply a browser provider that is safe to run outside the user’s desktop. Non-loopback local-CDP exposure is refused.

## Lifecycle and pacing seams

`LifecycleBus` emits redacted before/after events around capture, mutation, verification, completion, and failure. Before hooks may veto; after hooks are best-effort and their failures are journaled. `PacingPolicy` sits at the rendered-browser action boundary, where it can delay navigation, click, fill, and submit operations or require manual continuation.

## Data flow

1. The caller supplies a path or structured request.
2. The application validates the request and produces a bounded preview.
3. Reads call the provider and return observable page state.
4. Mutations create an operation record, require explicit confirmation, perform one intent-level action, and verify the resulting visible state.
5. The journal records success or failure without storing secrets or full page dumps.

## Failure policy

Ambiguous tabs, missing semantic controls, authentication challenges, unsupported profile sections, limit violations, and failed verification are hard failures. The provider never falls back to private endpoints or broad scraping when a visible control cannot be found.
