---
status: accepted
---

# Keep ChatGPT browser handoff behind a provider boundary

The CLI, plugin, stdio MCP server, and Streamable HTTP MCP server use one `BrowserProvider` contract. The first concrete provider attaches to an explicitly CDP-enabled, authenticated Chrome session; ChatGPT Desktop and its browser extension remain a user-approved handoff surface rather than an assumed third-party control API. This is the least surprising design while current OpenAI guidance separates existing Chrome-session use from built-in-browser WebMCP site tools.

## Considered options

- Pretend an MCP server can directly control the ChatGPT Chrome extension: rejected because no supported public API establishes that contract.
- Depend only on the built-in browser's site tools: rejected because it does not share the user's existing Chrome profile by default.
- Couple every command directly to Playwright: rejected because it would duplicate behavior and make a future supported browser provider expensive to add.
