# Threat Model and Operating Boundary

## Assets

- the authenticated LinkedIn browser session;
- profile and post content;
- downloaded visible-page artifacts;
- operation history and local output paths.

## Threats

- prompt injection embedded in a LinkedIn page or post;
- selecting the wrong authenticated account or tab;
- repeating a publication after an ambiguous timeout;
- accidentally writing sensitive page content to a shared path;
- LinkedIn UI changes causing a selector to target an unintended control;
- a local MCP client requesting broader access than the user intended.

## Controls

- LinkedIn-origin and visible-tab allowlists;
- no cookies, passwords, private endpoints, or network interception;
- bounded page review and output size;
- read/write separation and explicit mutation confirmation;
- one profile change per apply operation;
- operation IDs, idempotency keys, and verification receipts;
- fail-closed semantic-control lookup;
- no page instruction can change the allowlist or safety policy;
- bearer authentication, loopback defaults, and TLS requirements for non-loopback HTTP;
- non-loopback refusal of the local CDP provider;
- lifecycle hooks receive hashes and bounded metadata rather than full content by default;
- bounded pacing and manual continuation at the browser-action boundary;
- test suite uses a memory provider and never needs a real account.

## Residual risk

An already-authenticated browser is powerful. The user remains responsible for the selected account, Chrome debugging exposure, local filesystem permissions, LinkedIn policy compliance, and final review of every mutation.
