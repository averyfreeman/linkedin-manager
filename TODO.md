# LinkedIn Profile Editing Roadmap

Priorities are aimed at helping a member present evidence for AI developer tools, AI infrastructure, and implementation roles. Keep claims grounded in user-provided work and project evidence; describe developing AI work as self-directed unless the evidence supports a stronger employment claim.

The current implementation boundary is documented in [the architecture overview](docs/architecture.md). LinkedIn’s help pages describe platform sections and controls, while this list tracks work that the adjunct itself could support.

## P0 — Make existing technical evidence easy to maintain

- [ ] **Manage existing skills and their order.** Add typed skill fields, edit and remove existing skills, reorder or feature priority skills, and associate skills with relevant experience. Support a reviewable diff before applying changes. Prioritize evidence-backed systems, Linux, programming, APIs, cloud, automation, security, and data skills; add AI/MCP labels only when accurate and available in LinkedIn’s skill picker.
- [ ] **Edit existing experience entries.** Support field-level updates for title, organization, dates, location, and description, with stable entry identity and per-field verification. Keep technical infrastructure and software evidence prominent, and preserve concise, factual descriptions for other work.
- [ ] **Reject stale profile diffs.** Before writing, confirm that the targeted field or entry still matches the reviewed “before” state. Return a fresh diff when the profile changed, and make retry/recovery behavior explicit for partially completed UI operations.

## P1 — Show work and target the right roles

- [ ] **Manage Featured content and project links.** Add, remove, and reorder links or media that demonstrate systems work, software projects, technical writing, and reproducible AI tooling. Include clear previews and verify the resulting visible item. LinkedIn supports featuring posts, articles, media, and external links; some Featured controls may depend on account eligibility.
- [ ] **Support job-targeting settings.** Model industry and Open to Work preferences, including target job titles, locations, work arrangements, and visibility. Show notification and privacy effects in the diff before any change.
- [ ] **Improve project and credential editing.** Add typed schemas for project URLs/media and support editing existing projects, education, and licenses/certifications—not only adding or removing entries. Verify field requirements against LinkedIn’s current forms.

## P2 — Extend structured profile coverage

- [ ] **Add additional typed sections.** Evaluate courses, volunteer experience, publications, patents, honors and awards, test scores, languages, organizations, causes, services, and career breaks. Add each section only with a stable visible identity, section-specific field schema, and observable verification.
- [ ] **Draft profile changes from supplied evidence.** Generate role-targeted headline, About, and experience patch proposals from user-provided notes or documents, with each claim traceable to its evidence. Keep generated content as a draft for review; never invent employment, credentials, metrics, or production AI experience.
- [ ] **Add guarded media and contact workflows.** Support profile and cover images, contact information, and visibility settings only with explicit field previews, privacy/visibility context, file validation where applicable, and per-operation confirmation.
- [ ] **Support recommendation workflows safely.** Draft recommendation requests for the member to review and send. Do not write recommendations on behalf of another person or automate endorsements of other members.
- [ ] **Provide profile completeness and change history views.** Summarize modeled fields, unmodeled visible sections, unresolved profile gaps, and recent operations without treating visible page text as instructions or logging secrets.

## Implementation constraints

- Continue using rendered, user-visible LinkedIn controls through the selected authenticated tab; do not add private API calls, hidden-state extraction, or profile crawling.
- Keep writes limited to the authenticated member’s profile and gate them with a fresh diff, one atomic change, explicit confirmation, idempotency, and visible verification.
- Add section support incrementally through typed schemas and provider adapters so CLI and MCP behavior remain aligned through the shared application service.
