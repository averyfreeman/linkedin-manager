import { parse as parseYaml } from "yaml";
import { AdjunctError } from "./errors.js";

export interface MarkdownDocument {
  content: string;
  data: Record<string, unknown>;
}

const frontmatterPattern = /^---[ \t]*\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/;

export function parseMarkdownDocument(markdown: string): MarkdownDocument {
  const normalized = markdown.replace(/^\uFEFF/, "");
  const match = frontmatterPattern.exec(normalized);
  if (!match) return { content: normalized, data: {} };

  let parsed: unknown;
  try {
    parsed = parseYaml(match[1] ?? "");
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new AdjunctError(`Invalid YAML frontmatter: ${detail}`, { code: "INVALID_INPUT", cause });
  }

  if (parsed === null || parsed === undefined) parsed = {};
  if (typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AdjunctError("Markdown frontmatter must be a YAML mapping.", { code: "INVALID_INPUT" });
  }

  return {
    content: normalized.slice(match[0].length),
    data: parsed as Record<string, unknown>,
  };
}
