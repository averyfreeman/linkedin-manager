import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { describe, test } from "node:test";
import { MemoryOperationJournal } from "./journal.js";
import { startHttpMcpServer } from "./mcp-http.js";
import { MemoryBrowserProvider } from "./provider.js";
import { LinkedInManager } from "./service.js";

async function freePort(): Promise<number> {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return port;
}

describe("Streamable HTTP MCP boundary", () => {
  test("refuses non-loopback local-provider exposure", async () => {
    await assert.rejects(
      async () => startHttpMcpServer({ host: "0.0.0.0", port: await freePort(), authToken: "test-token", tlsKeyFile: "unused.key", tlsCertFile: "unused.crt" }),
      { code: "REMOTE_PROVIDER_REQUIRED" },
    );
  });

  test("serves health and protects MCP requests with bearer auth", async () => {
    const handle = await startHttpMcpServer({
      host: "127.0.0.1",
      port: await freePort(),
      authToken: "test-token",
      service: new LinkedInManager(new MemoryBrowserProvider(), new MemoryOperationJournal()),
    });
    try {
      const health = await fetch(`http://${handle.host}:${handle.port}/healthz`);
      assert.equal(health.status, 200);
      assert.equal((await health.json()).ok, true);

      const unauthorized = await fetch(`http://${handle.host}:${handle.port}/mcp`, { method: "POST" });
      assert.equal(unauthorized.status, 401);

      const initialized = await fetch(`http://${handle.host}:${handle.port}/mcp`, {
        method: "POST",
        headers: {
          authorization: "Bearer test-token",
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "test-client", version: "1.0.0" },
          },
        }),
      });
      assert.equal(initialized.status, 200);
    } finally {
      await handle.close();
    }
  });
});
