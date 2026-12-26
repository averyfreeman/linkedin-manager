# LinkedIn Browser Manager Context

This glossary defines the domain language shared by the CLI, the local MCP server, and the browser provider. It deliberately avoids implementation details.

## Browser work

**Manager**:
A local tool that prepares, observes, or performs an explicitly authorized action in a user-owned browser session.
_Avoid_: bot, scraper, crawler

**Browser provider**:
The boundary that exposes approved browser capabilities to the application without exposing raw browser primitives to callers.
_Avoid_: driver, browser API

**Visible-tab scope**:
The currently open, user-identifiable browser tab selected for an operation.
_Avoid_: browser-wide access, account scope

**Rendered control**:
A user-visible page control identified by semantic role, accessible name, or stable visible structure.
_Avoid_: private endpoint, hidden selector

**Page review**:
A bounded observation of visible page state, including its URL, title, text, and selected links.
_Avoid_: scrape, crawl, dump

## Profile and publishing

**Profile snapshot**:
A timestamped representation of the visible member profile, including modeled fields and preserved unmodeled sections.
_Avoid_: profile record, database row

**Profile patch**:
A requested set of scalar updates and explicit collection additions or removals expressed in a reviewable document.
_Avoid_: overwrite, sync

**Profile change**:
One atomic, reviewable update, addition, or removal derived from a profile patch.
_Avoid_: batch mutation

**Post draft**:
A parsed and validated post that has not yet been submitted to LinkedIn.
_Avoid_: scheduled post, published post

**Publication**:
The explicit submission of a post draft through the visible LinkedIn composer followed by verification.
_Avoid_: send, upload

## Safety and integration

**Mutation gate**:
The explicit dry-run and confirmation boundary required before a local action can change LinkedIn or write a user-requested artifact.
_Avoid_: approval flag, bypass

**Operation**:
A journaled attempt with a stable identifier, intent, status, timing, and result or failure.
_Avoid_: request, log line

**Idempotency key**:
A caller-supplied identity that lets a retry recognize the same requested mutation instead of repeating it.
_Avoid_: random request ID

**ChatGPT browser handoff**:
The user-approved use of ChatGPT Desktop and its browser extension to provide context from an existing authenticated tab; it is not a programmable third-party extension API.
_Avoid_: plugin-controlled Chrome, remote browser

**MCP manager**:
The local stdio Model Context Protocol server exposing the same intent-level operations as the CLI.
_Avoid_: LinkedIn plugin API

