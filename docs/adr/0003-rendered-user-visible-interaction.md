---
status: accepted
---

# Interact only through the rendered user-visible LinkedIn surface

The provider may read bounded visible text and use accessible labels, semantic roles, and visible controls in the selected LinkedIn tab. It must not call private LinkedIn APIs, intercept network traffic, inspect hidden application state, crawl profiles, or silently broaden the tab scope. If the rendered surface is ambiguous or changed, the operation fails closed.

## Consequences

The adapter is more sensitive to ordinary LinkedIn UI changes, but its behavior remains explainable to the user and avoids creating a private API dependency or a hidden data-extraction path.

