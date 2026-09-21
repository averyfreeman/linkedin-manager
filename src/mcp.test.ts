import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { MCP_TOOL_DESCRIPTIONS, MCP_TOOL_NAMES } from "./mcp.js";

describe("MCP tool contract", () => {
  test("uses descriptive snake_case intent-level names", () => {
    assert.equal(MCP_TOOL_NAMES.length, 9);
    for (const name of MCP_TOOL_NAMES) {
      assert.match(name, /^[a-z][a-z0-9_]*$/);
      assert.ok(MCP_TOOL_DESCRIPTIONS[name as keyof typeof MCP_TOOL_DESCRIPTIONS].length > 30);
      assert.match(MCP_TOOL_DESCRIPTIONS[name as keyof typeof MCP_TOOL_DESCRIPTIONS], /Use /);
    }
  });
});
