---
status: accepted
---

# Make the CLI and MCP server two front doors to one application service

Every supported operation is defined once in a shared TypeScript application service. The CLI provides stable flags, exit codes, and JSON output for shell automation; the stdio MCP server provides intent-level tools with the same input validation, dry-run defaults, confirmation gates, and operation results. This prevents conversational and scheduled workflows from drifting into different safety behavior.

## Considered options

- Implement MCP handlers independently from the CLI: rejected because duplicated browser logic would create inconsistent safety and verification.
- Expose raw browser primitives over MCP: rejected because it is too chatty, difficult to audit, and broader than the requested LinkedIn intent surface.

