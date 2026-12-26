import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ManagerError } from "./errors.js";
import { LifecycleBus } from "./lifecycle.js";
import { MemoryOperationJournal } from "./journal.js";
import { parsePostMarkdown } from "./post.js";
import { MemoryBrowserProvider } from "./provider.js";
import { LinkedInManager } from "./service.js";

describe("lifecycle hooks", () => {
  test("before hooks can veto a mutation", async () => {
    const provider = new MemoryBrowserProvider();
    const lifecycle = new LifecycleBus([{
      name: "policy",
      hook: { before: () => { throw new ManagerError("blocked", { code: "LIFECYCLE_VETO" }); } },
    }]);
    const service = new LinkedInManager(provider, new MemoryOperationJournal(), { lifecycle });
    await assert.rejects(
      () => service.publishPost(parsePostMarkdown("blocked"), { confirm: true, dryRun: false }),
      { code: "LIFECYCLE_VETO" },
    );
    assert.deepEqual(provider.publishedPosts, []);
  });

  test("after hook failures are journaled without undoing verified work", async () => {
    const provider = new MemoryBrowserProvider();
    const lifecycle = new LifecycleBus([{
      name: "audit-sink",
      hook: { after: (event) => { if (event.name === "content.publish.verified") throw new Error("sink unavailable"); } },
    }]);
    const service = new LinkedInManager(provider, new MemoryOperationJournal(), { lifecycle });
    const outcome = await service.publishPost(parsePostMarkdown("published"), { confirm: true, dryRun: false });
    assert.equal(outcome.status, "succeeded");
    assert.deepEqual(provider.publishedPosts, ["published"]);
    const operation = await service.getOperation(outcome.operationId);
    assert.equal(operation.lifecycle?.afterHookFailures[0]?.event, "content.publish.verified");
    assert.equal(operation.lifecycle?.afterHookFailures[0]?.hook, "audit-sink");
  });
});
