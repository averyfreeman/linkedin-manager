import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { MemoryOperationJournal } from "./journal.js";
import { parsePostMarkdown } from "./post.js";
import { MemoryBrowserProvider } from "./provider.js";
import { LinkedInManager } from "./service.js";
import type { ProfileChange } from "./types.js";

describe("application service safety boundary", () => {
  test("plans a profile mutation without touching the provider", async () => {
    const provider = new MemoryBrowserProvider();
    const service = new LinkedInManager(provider, new MemoryOperationJournal());
    const change: ProfileChange = { operation: "update", field: "headline", before: "Existing headline", after: "New headline" };
    const outcome = await service.applyProfileChange(change, { confirm: false, dryRun: true });
    assert.equal(outcome.status, "planned");
    assert.equal(provider.appliedChanges.length, 0);
  });

  test("applies one confirmed profile change and verifies it", async () => {
    const provider = new MemoryBrowserProvider();
    const service = new LinkedInManager(provider, new MemoryOperationJournal());
    const outcome = await service.applyProfileChange({ operation: "update", field: "headline", after: "New headline" }, { confirm: true, dryRun: false });
    assert.equal(outcome.status, "succeeded");
    assert.equal(provider.appliedChanges.length, 1);
    assert.equal((await service.inspectProfile()).fields.headline, "New headline");
  });

  test("does not publish without confirmation and supports idempotent reuse", async () => {
    const provider = new MemoryBrowserProvider();
    const service = new LinkedInManager(provider, new MemoryOperationJournal());
    const draft = parsePostMarkdown("A post for testing");
    const planned = await service.publishPost(draft, { confirm: false, dryRun: true, idempotencyKey: "post-1" });
    assert.equal(planned.status, "planned");
    assert.equal(provider.publishedPosts.length, 0);
    const reused = await service.publishPost(draft, { confirm: true, dryRun: false, idempotencyKey: "post-1" });
    assert.equal(reused.status, "planned");
    assert.equal(provider.publishedPosts.length, 0);
  });

  test("publishes only after an explicit confirmed operation", async () => {
    const provider = new MemoryBrowserProvider();
    const service = new LinkedInManager(provider, new MemoryOperationJournal());
    const outcome = await service.publishPost(parsePostMarkdown("A confirmed post"), { confirm: true, dryRun: false });
    assert.equal(outcome.status, "succeeded");
    assert.deepEqual(provider.publishedPosts, ["A confirmed post"]);
  });
});
