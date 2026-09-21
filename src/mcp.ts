import path from "node:path";
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { toAdjunctError } from "./errors.js";
import { FileOperationJournal } from "./journal.js";
import { parsePostMarkdown } from "./post.js";
import { parseProfileMarkdown } from "./profile.js";
import { CdpBrowserProvider } from "./provider.js";
import { LinkedInAdjunct } from "./service.js";

export const MCP_TOOL_DESCRIPTIONS = {
  list_linkedin_tabs: "List open browser tabs visible to the local LinkedIn provider and identify which tabs are LinkedIn pages. Use when selecting or verifying the authenticated tab before any review or mutation.",
  review_linkedin_page: "Read bounded visible text and same-site links from one already-open LinkedIn tab. Returns observable page state without changing the page. Use before downloading, reviewing, or deciding which intent-level action is appropriate.",
  download_linkedin_page: "Save a bounded visible-page review from an already-open LinkedIn tab to an explicit local path. Returns the path, byte count, hash, and captured review. Use when the user has requested a local artifact; set confirm to true to write it.",
  inspect_linkedin_profile: "Capture the visible authenticated member profile as structured fields, collections, and preserved sections. Returns a timestamped profile snapshot without changing LinkedIn. Use before comparing or applying a profile patch.",
  diff_linkedin_profile: "Compare a Markdown profile patch with the current visible authenticated profile. Returns independent, reviewable changes and the source snapshot. Use before applying any profile replacement or collection edit.",
  apply_linkedin_profile_change: "Apply and verify exactly one selected LinkedIn profile change through visible rendered controls. Returns an operation receipt or a dry-run plan. Use only after reviewing the diff; set confirm to true and dry_run to false to mutate.",
  preview_linkedin_post: "Parse and validate post Markdown, transform supported emphasis, and return a bounded publication preview with a content hash. Use before asking to publish a post.",
  publish_linkedin_post: "Submit one validated post through the visible LinkedIn composer and verify the result. Returns a journaled operation receipt. Use only after preview; set confirm to true and dry_run to false to publish.",
  get_linkedin_operation: "Read one local operation record by stable ID, including planned, succeeded, or failed status. Use when a browser timeout makes a mutation outcome ambiguous before retrying.",
} as const;

export const MCP_TOOL_NAMES = Object.keys(MCP_TOOL_DESCRIPTIONS);

const profileChangeSchema = z.object({
  operation: z.enum(["update", "add", "remove"]).describe("One atomic profile operation."),
  field: z.enum(["headline", "about", "location", "vanityName"]).optional().describe("Scalar profile field for an update."),
  kind: z.enum(["experience", "education", "project", "skill", "certification"]).optional().describe("Collection kind for an add or remove."),
  id: z.string().optional().describe("Visible collection entry identifier for a removal."),
  before: z.string().optional().describe("Expected current value, when known."),
  after: z.string().optional().describe("Desired scalar value for an update."),
  fields: z.record(z.string(), z.string()).optional().describe("Field/value map for a collection addition."),
}).strict().describe("Exactly one reviewable LinkedIn profile change.");

function textResult(value: unknown): { content: [{ type: "text"; text: string }] } {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function errorResult(error: unknown): { content: [{ type: "text"; text: string }]; isError: true } {
  const adjunctError = toAdjunctError(error);
  return {
    content: [{
      type: "text",
      text: JSON.stringify({ error: { code: adjunctError.code, message: adjunctError.message, retryable: adjunctError.retryable } }, null, 2),
    }],
    isError: true,
  };
}

async function safeTool<T>(action: () => Promise<T> | T): Promise<ReturnType<typeof textResult> | ReturnType<typeof errorResult>> {
  try {
    return textResult(await action());
  } catch (error) {
    return errorResult(error);
  }
}

export function createMcpServer(service: LinkedInAdjunct): McpServer {
  const server = new McpServer({ name: "linkedin-chatgpt-adjunct", version: "0.2.0" });

  server.tool("list_linkedin_tabs", MCP_TOOL_DESCRIPTIONS.list_linkedin_tabs, {}, async () => safeTool(() => service.listTabs()));

  server.tool("review_linkedin_page", MCP_TOOL_DESCRIPTIONS.review_linkedin_page, {
    tab_id: z.string().optional().describe("Selected tab ID returned by list_linkedin_tabs; omit only when exactly one LinkedIn tab is open."),
    max_chars: z.number().int().min(1).max(25_000).default(12_000).describe("Maximum visible characters to return."),
  }, async ({ tab_id, max_chars }) => safeTool(() => service.reviewPage({ ...(tab_id ? { tabId: tab_id } : {}), maxChars: max_chars })));

  server.tool("download_linkedin_page", MCP_TOOL_DESCRIPTIONS.download_linkedin_page, {
    output_path: z.string().min(1).describe("Explicit local destination path for the bounded review artifact."),
    tab_id: z.string().optional().describe("Selected tab ID returned by list_linkedin_tabs."),
    max_chars: z.number().int().min(1).max(25_000).default(12_000).describe("Maximum visible characters to save."),
    confirm: z.boolean().default(false).describe("Explicitly authorize writing the requested local artifact."),
    dry_run: z.boolean().default(false).describe("When true, return the plan without writing the artifact."),
    idempotency_key: z.string().optional().describe("Stable retry key for this requested download."),
  }, async ({ output_path, tab_id, max_chars, confirm, dry_run, idempotency_key }) => safeTool(() => service.downloadPage({ outputPath: output_path, ...(tab_id ? { tabId: tab_id } : {}), maxChars: max_chars }, { confirm, dryRun: dry_run, ...(idempotency_key ? { idempotencyKey: idempotency_key } : {}) })));

  server.tool("inspect_linkedin_profile", MCP_TOOL_DESCRIPTIONS.inspect_linkedin_profile, {
    tab_id: z.string().optional().describe("Selected tab ID returned by list_linkedin_tabs."),
  }, async ({ tab_id }) => safeTool(() => service.inspectProfile(tab_id)));

  server.tool("diff_linkedin_profile", MCP_TOOL_DESCRIPTIONS.diff_linkedin_profile, {
    patch_markdown: z.string().min(1).describe("Markdown profile patch containing explicit scalar, add, or remove sections."),
    tab_id: z.string().optional().describe("Selected tab ID returned by list_linkedin_tabs."),
  }, async ({ patch_markdown, tab_id }) => safeTool(async () => service.diffProfile(parseProfileMarkdown(patch_markdown), tab_id)));

  server.tool("apply_linkedin_profile_change", MCP_TOOL_DESCRIPTIONS.apply_linkedin_profile_change, {
    change: profileChangeSchema,
    tab_id: z.string().optional().describe("Selected tab ID returned by list_linkedin_tabs."),
    confirm: z.boolean().default(false).describe("Explicitly authorize applying this one profile change."),
    dry_run: z.boolean().default(false).describe("When true, return the plan without changing LinkedIn."),
    idempotency_key: z.string().optional().describe("Stable retry key for this requested profile change."),
  }, async ({ change, tab_id, confirm, dry_run, idempotency_key }) => safeTool(() => service.applyProfileChange(change, { confirm, dryRun: dry_run, ...(tab_id ? { tabId: tab_id } : {}), ...(idempotency_key ? { idempotencyKey: idempotency_key } : {}) })));

  server.tool("preview_linkedin_post", MCP_TOOL_DESCRIPTIONS.preview_linkedin_post, {
    post_markdown: z.string().min(1).describe("Markdown post content, including optional frontmatter tags and draft flag."),
  }, async ({ post_markdown }) => safeTool(() => service.previewPost(parsePostMarkdown(post_markdown))));

  server.tool("publish_linkedin_post", MCP_TOOL_DESCRIPTIONS.publish_linkedin_post, {
    post_markdown: z.string().min(1).describe("Markdown post content that has already been reviewed or previewed."),
    tab_id: z.string().optional().describe("Selected tab ID returned by list_linkedin_tabs."),
    confirm: z.boolean().default(false).describe("Explicitly authorize publication to LinkedIn."),
    dry_run: z.boolean().default(false).describe("When true, return the plan without publishing."),
    idempotency_key: z.string().optional().describe("Stable retry key to prevent duplicate publication after an ambiguous timeout."),
  }, async ({ post_markdown, tab_id, confirm, dry_run, idempotency_key }) => safeTool(() => service.publishPost(parsePostMarkdown(post_markdown), { confirm, dryRun: dry_run, ...(tab_id ? { tabId: tab_id } : {}), ...(idempotency_key ? { idempotencyKey: idempotency_key } : {}) })));

  server.tool("get_linkedin_operation", MCP_TOOL_DESCRIPTIONS.get_linkedin_operation, {
    operation_id: z.string().min(1).describe("Stable operation ID returned by a mutating tool."),
  }, async ({ operation_id }) => safeTool(() => service.getOperation(operation_id)));

  return server;
}

export function createDefaultMcpService(): LinkedInAdjunct {
  const debugPort = Number(process.env.LINKEDIN_DEBUG_PORT ?? "9222");
  const provider = new CdpBrowserProvider({
    debugPort,
    ...(process.env.LINKEDIN_TAB_ID ? { tabId: process.env.LINKEDIN_TAB_ID } : {}),
  });
  const journal = new FileOperationJournal(path.resolve(process.env.LINKEDIN_ADJUNCT_JOURNAL ?? ".linkedin-adjunct/operations.jsonl"));
  return new LinkedInAdjunct(provider, journal, { defaultMaxChars: 12_000 });
}

export async function runMcpServer(): Promise<void> {
  const server = createMcpServer(createDefaultMcpService());
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMcpServer().catch((error) => {
    const adjunctError = toAdjunctError(error);
    process.stderr.write(`${JSON.stringify({ error: { code: adjunctError.code, message: adjunctError.message } })}\n`);
    process.exitCode = adjunctError.exitCode;
  });
}
