---
status: accepted
---

# Rename legacy `linkedin-adjunct` identifiers to `linkedin-manager`

## Context

Earlier releases used `linkedin-adjunct` / `linkedin-chatgpt-adjunct` names for the CLI binaries, MCP server entries, environment variables, skill folder, default state directory, examples, and documentation. The plugin and repository were later renamed to `linkedin-manager` / LinkedIn Management, leaving active code and docs split across both names. Those legacy aliases are removed rather than kept as compatibility shims.

## Decision

Adopt `linkedin-manager` consistently everywhere and treat the old names as a breaking change:

- CLI binaries: `linkedin-adjunct`, `linkedin-adjunct-mcp`, `linkedin-adjunct-mcp-http` become `linkedin-manager`, `linkedin-manager-mcp`, `linkedin-manager-mcp-http`.
- MCP server entries: `linkedin-adjunct-local` and `linkedin-adjunct-https` become `linkedin-manager-local` and `linkedin-manager-https`.
- Environment variables: `LINKEDIN_ADJUNCT_*` becomes `LINKEDIN_MANAGER_*`.
- Default state directory: `.linkedin-adjunct/` becomes `.linkedin-manager/`.
- Operating skill folder and frontmatter name: `skills/linkedin-adjunct` becomes `skills/linkedin-manager`.
- Code identifiers: `AdjunctError`/`AdjunctErrorCode`/`toAdjunctError` and `LinkedInAdjunct` become manager equivalents.

The old names are not retained as aliases. Users must update scripts, MCP client configurations, environment files, and journal/state paths; existing state directories are not migrated automatically.

## Consequences

- External scripts and MCP configurations relying on the old binary names, server keys, or environment variables fail loudly and must be renamed.
- The codebase and documentation use one name, reducing broken references and split terminology.
- Historical `_deprecated/` planning files remain as archived context but use current naming in their text.
