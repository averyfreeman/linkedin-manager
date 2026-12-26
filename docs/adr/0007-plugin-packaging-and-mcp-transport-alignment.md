---
status: accepted
---

# Package the manager as a private plugin with stdio-first MCP transport

The project is distributed as a repo-local OpenAI/Codex marketplace plugin. The plugin wraps the existing CLI and MCP runtime; it does not duplicate LinkedIn behavior or assume that a marketplace plugin can directly control a browser extension.

## Decision

- Use the official plugin-creator scaffold with `.codex-plugin/plugin.json`, `.mcp.json`, an agent skill, and a launcher script.
- Keep the default marketplace entry private and repo-local at `.agents/plugins/marketplace.json`.
- Advertise local stdio MCP in the plugin because it can safely reach the user’s local CDP-enabled Chrome session.
- Provide a shared MCP server factory and a standards-compliant Streamable HTTP entrypoint at `/mcp`, with `/healthz` for liveness.
- Require bearer authentication for non-loopback HTTP and require native TLS certificates for non-loopback binding. Reverse-proxy TLS remains supported.
- Refuse non-loopback use of the local CDP provider unless a future explicit remote provider is installed. A public HTTP listener must never accidentally expose a local authenticated browser.
- Do not add a `hooks` field to the plugin manifest. Runtime lifecycle hooks are application interfaces and ADR proposals, not an unsupported marketplace manifest feature.

## Consequences

The plugin works locally without publishing a hosted service. Operators who need HTTPS can run `linkedin-manager-mcp-http`, terminate TLS in a reverse proxy or configure native certificates, and provide an explicit remote browser provider before exposing it beyond loopback. ChatGPT Desktop integration remains subject to the client’s current MCP configuration and permission model.

The transport layer is reusable for future deployments, while the browser-provider boundary prevents transport choice from silently changing the security model.
