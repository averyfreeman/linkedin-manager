import { MCP_TOOL_DESCRIPTIONS, MCP_TOOL_NAMES } from "./mcp.js";

const issues: string[] = [];
for (const name of MCP_TOOL_NAMES) {
  if (!/^[a-z][a-z0-9_]*$/.test(name)) issues.push(`Tool '${name}' is not snake_case.`);
  const description = MCP_TOOL_DESCRIPTIONS[name as keyof typeof MCP_TOOL_DESCRIPTIONS];
  if (description.length < 30) issues.push(`Tool '${name}' description is too short.`);
  if (!description.includes("Use ")) issues.push(`Tool '${name}' description lacks usage guidance.`);
}
if (issues.length) {
  process.stderr.write(`${issues.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Validated ${MCP_TOOL_NAMES.length} MCP tool descriptions.\n`);
}

