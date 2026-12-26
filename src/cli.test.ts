import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Writable } from "node:stream";
import { runCli } from "./cli.js";
import { MemoryOperationJournal } from "./journal.js";
import { MemoryBrowserProvider } from "./provider.js";
import { LinkedInManager } from "./service.js";

function capture(): { chunks: string[]; stream: Writable } {
  const chunks: string[] = [];
  const stream = new Writable({ write(chunk: unknown, _encoding: BufferEncoding, callback: (error?: Error | null) => void) { chunks.push(String(chunk)); callback(); } });
  return { chunks, stream };
}

describe("CLI contract", () => {
  test("lists memory-provider tabs as JSON", async () => {
    const output = capture();
    const code = await runCli(["session", "tabs", "--json"], { service: new LinkedInManager(new MemoryBrowserProvider(), new MemoryOperationJournal()), output: output.stream, error: output.stream });
    assert.equal(code, 0);
    assert.match(output.chunks.join(""), /tab-0/);
  });

  test("returns a dry-run for profile apply without --yes", async () => {
    const output = capture();
    const code = await runCli(["profile", "apply", "--file", "examples/profile-patch.md", "--field", "headline"], { service: new LinkedInManager(new MemoryBrowserProvider(), new MemoryOperationJournal()), output: output.stream, error: output.stream });
    assert.equal(code, 0);
    assert.match(output.chunks.join(""), /planned/);
  });
});
