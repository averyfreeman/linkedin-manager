import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { diffProfile, parseProfileMarkdown, profileToMarkdown, selectProfileChange } from "./profile.js";
import type { ProfileSnapshot } from "./types.js";

const current: ProfileSnapshot = {
  capturedAt: "2026-01-01T00:00:00.000Z",
  profileUrl: "https://www.linkedin.com/in/me/",
  fields: { headline: "Old headline", about: "Same about" },
  collections: {},
  sections: [],
};

describe("profile patch model", () => {
  test("parses scalar and collection operations", () => {
    const patch = parseProfileMarkdown(`---\nprofile: self\n---\n\n## headline\n\nNew headline\n\n## experience\n\n### add\n\n- title: Principal Engineer\n- company: Example Corp\n\n### remove\n\n- id: experience-123\n`);
    assert.equal(patch.set.headline, "New headline");
    assert.equal(patch.add[0]?.fields.company, "Example Corp");
    assert.equal(patch.remove[0]?.id, "experience-123");
  });

  test("produces one independent update", () => {
    const patch = parseProfileMarkdown("## headline\n\nNew headline");
    assert.deepEqual(diffProfile(current, patch), [{ operation: "update", field: "headline", before: "Old headline", after: "New headline" }]);
  });

  test("requires an explicit selector for an ambiguous diff", () => {
    const changes = diffProfile(current, parseProfileMarkdown("## headline\n\nNew headline\n\n## about\n\nNew about"));
    assert.throws(() => selectProfileChange(changes), /exactly one/);
    assert.equal(selectProfileChange(changes, "headline").after, "New headline");
  });

  test("preserves unmodeled sections when rendering", () => {
    const markdown = profileToMarkdown({ ...current, sections: [{ heading: "honors", text: "Community award" }] });
    assert.match(markdown, /## honors\n\nCommunity award/);
  });
});
