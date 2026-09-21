import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parsePostMarkdown } from "./post.js";

describe("post parsing", () => {
  test("renders emphasis and metadata footer", () => {
    const draft = parsePostMarkdown(`---\nTags: ["@tools"]\nCategories: ["#typescript"]\n---\n# Hello\nThis is **bold** and *italic*.`);
    assert.match(draft.content, /𝐛𝐨𝐥𝐝/);
    assert.match(draft.content, /𝑖𝑡𝑎𝑙𝑖𝑐/);
    assert.equal(draft.content.endsWith("@tools #typescript"), true);
  });

  test("refuses oversized content", () => {
    assert.throws(() => parsePostMarkdown("x".repeat(3_001)), /limited to 3,000/);
  });

  test("retains draft metadata", () => {
    assert.equal(parsePostMarkdown("---\nDraft: true\n---\nKeep this local").draft, true);
  });
});
