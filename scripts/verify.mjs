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

const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const manifest = JSON.parse(await readFile(path.join(root, "plugins/linkedin-chatgpt-adjunct/.codex-plugin/plugin.json"), "utf8"));
if (manifest.name !== packageJson.name || manifest.version !== packageJson.version) throw new Error("Plugin manifest metadata is inconsistent.");
if (manifest.mcpServers !== "./.mcp.json" || manifest.skills !== "./skills/") throw new Error("Plugin manifest paths are inconsistent.");

const portableManifest = JSON.parse(await readFile(path.join(root, "plugins/linkedin-chatgpt-adjunct/plugin.json"), "utf8"));
if (portableManifest.name !== packageJson.name || portableManifest.version !== packageJson.version) throw new Error("Portable plugin.json metadata is inconsistent.");

const mcp = JSON.parse(await readFile(path.join(root, "plugins/linkedin-chatgpt-adjunct/.mcp.json"), "utf8"));
if (!mcp.mcpServers?.["linkedin-adjunct-local"]?.command) throw new Error("Local MCP server configuration is missing.");

const portableMcp = JSON.parse(await readFile(path.join(root, "plugins/linkedin-chatgpt-adjunct/mcp.json"), "utf8"));
if (portableMcp.mcpServers?.["linkedin-adjunct-local"]?.type !== "stdio" || !portableMcp.mcpServers?.["linkedin-adjunct-local"]?.command) throw new Error("Portable mcp.json server configuration is missing.");

const marketplace = JSON.parse(await readFile(path.join(root, ".agents/plugins/marketplace.json"), "utf8"));
if (!marketplace.plugins?.some((plugin) => plugin.name === "linkedin-chatgpt-adjunct")) throw new Error("Marketplace plugin entry is missing.");

console.log("All repository and plugin structural checks passed.");
