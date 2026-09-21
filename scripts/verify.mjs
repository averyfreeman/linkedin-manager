import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const commands = [
  ["npm", ["run", "typecheck"]],
  ["npm", ["test"]],
  ["npm", ["run", "build"]],
  ["npm", ["run", "schema:check"]],
  ["npm", ["audit", "--omit=dev"]],
];

for (const [command, args] of commands) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const manifest = JSON.parse(await readFile(path.join(root, "plugins/linkedin-chatgpt-adjunct/.codex-plugin/plugin.json"), "utf8"));
if (manifest.name !== "linkedin-chatgpt-adjunct" || manifest.version !== "0.2.0") throw new Error("Plugin manifest metadata is inconsistent.");
if (manifest.mcpServers !== "./.mcp.json" || manifest.skills !== "./skills/") throw new Error("Plugin manifest paths are inconsistent.");

const mcp = JSON.parse(await readFile(path.join(root, "plugins/linkedin-chatgpt-adjunct/.mcp.json"), "utf8"));
if (!mcp.mcpServers?.["linkedin-adjunct-local"]?.command) throw new Error("Local MCP server configuration is missing.");

const marketplace = JSON.parse(await readFile(path.join(root, ".agents/plugins/marketplace.json"), "utf8"));
if (!marketplace.plugins?.some((plugin) => plugin.name === "linkedin-chatgpt-adjunct")) throw new Error("Marketplace plugin entry is missing.");

console.log("All repository and plugin structural checks passed.");
