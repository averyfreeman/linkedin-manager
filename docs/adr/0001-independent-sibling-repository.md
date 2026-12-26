---
status: accepted
---

# Build the manager as an independent sibling repository

The existing `devtools-mcp-linkedin-post` checkout contains unrelated uncommitted changes and already has a narrow posting/profile implementation. The manager is therefore created as a new sibling repository under the same build directory, with a shared conceptual core but no destructive edits to the source checkout. This keeps the initial Git tree reviewable and lets the new project establish its own GitHub remote, release cadence, and MCP configuration.

## Considered options

- Modify the existing checkout in place: rejected because it would mix unrelated working-tree changes with a larger integration boundary.
- Add a nested package to the existing repository: rejected because the parent is not a repository boundary and the current package is not yet structured as a multi-package workspace.

