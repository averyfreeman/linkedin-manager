# Architecture

## Boundary map

```text
CLI ───────────────┐
                   ├── Application service ─── Operation journal
stdio MCP server ──┘             │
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

## Data flow

1. The caller supplies a path or structured request.
2. The application validates the request and produces a bounded preview.
3. Reads call the provider and return observable page state.
4. Mutations create an operation record, require explicit confirmation, perform one intent-level action, and verify the resulting visible state.
5. The journal records success or failure without storing secrets or full page dumps.

## Failure policy

Ambiguous tabs, missing semantic controls, authentication challenges, unsupported profile sections, limit violations, and failed verification are hard failures. The provider never falls back to private endpoints or broad scraping when a visible control cannot be found.

