import { createHash } from "node:crypto";
import { ManagerError } from "./errors.js";
import { parseMarkdownDocument } from "./markdown-document.js";
import type { PostDraft } from "./types.js";

export const LINKEDIN_MAX_POST_LENGTH = 3_000;

const BOLD_UPPER = "𝐀𝐁𝐂𝐃𝐄𝐅𝐆𝐇𝐈𝐉𝐊𝐋𝐌𝐍𝐎𝐏𝐐𝐑𝐒𝐓𝐔𝐕𝐖𝐗𝐘𝐙";
const BOLD_LOWER = "𝐚𝐛𝐜𝐝𝐞𝐟𝐠𝐡𝐢𝐣𝐤𝐥𝐦𝐧𝐨𝐩𝐪𝐫𝐬𝐭𝐮𝐯𝐰𝐱𝐲𝐳";
const ITALIC_UPPER = "𝐴𝐵𝐶𝐷𝐸𝐹𝐺𝐻𝐼𝐽𝐾𝐿𝑀𝑁𝑂𝑃𝑄𝑅𝑆𝑇𝑈𝑉𝑊𝑋𝑌𝑍";
const ITALIC_LOWER = "𝑎𝑏𝑐𝑑𝑒𝑓𝑔ℎ𝑖𝑗𝑘𝑙𝑚𝑛𝑜𝑝𝑞𝑟𝑠𝑡𝑢𝑣𝑤𝑥𝑦𝑧";

function mapUnicode(value: string, alphabet: string, replacement: string): string {
  const replacementCharacters = [...replacement];
  return [...value].map((character) => {
    const index = alphabet.indexOf(character);
    return index >= 0 ? replacementCharacters[index] ?? character : character;
  }).join("");
}

function transformEmphasis(value: string): string {
  return value
    .replace(/\*\*([^*]+)\*\*/g, (_, text: string) => mapUnicode(text, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", `${BOLD_UPPER}${BOLD_LOWER}`))
    .replace(/__([^_]+)__/g, (_, text: string) => mapUnicode(text, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", `${BOLD_UPPER}${BOLD_LOWER}`))
    .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, (_, text: string) => mapUnicode(text, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", `${ITALIC_UPPER}${ITALIC_LOWER}`))
    .replace(/(?<!_)_([^_]+)_(?!_)/g, (_, text: string) => mapUnicode(text, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", `${ITALIC_UPPER}${ITALIC_LOWER}`));
}

function asStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((item) => item.trim()).filter(Boolean);
  if (typeof value === "string") return value.split(/[\s,]+/).map((item) => item.trim()).filter(Boolean);
  return [];
}

export function renderPostContent(markdown: string, metadata: Record<string, unknown>): string {
  let content = markdown
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .trim();

  content = transformEmphasis(content);
  const tags = asStringList(metadata.Tags ?? metadata.tags);
  const categories = asStringList(metadata.Categories ?? metadata.categories);
  const footer = [...tags, ...categories].join(" ").trim();
  if (footer) content = `${content}\n\n${footer}`.trim();
  return content;
}

export function parsePostMarkdown(markdown: string, sourcePath?: string): PostDraft {
  const document = parseMarkdownDocument(markdown);
  const metadata = document.data;
  const content = renderPostContent(document.content, metadata);
  if (!content) throw new ManagerError("Cannot publish an empty LinkedIn post.", { code: "INVALID_INPUT" });
  if (content.length > LINKEDIN_MAX_POST_LENGTH) {
    throw new ManagerError(`LinkedIn posts are limited to ${LINKEDIN_MAX_POST_LENGTH.toLocaleString("en-US")} characters; received ${content.length.toLocaleString("en-US")}.`, {
      code: "LIMIT_EXCEEDED",
      details: { limit: LINKEDIN_MAX_POST_LENGTH, received: content.length },
    });
  }
  const draftValue = metadata.Draft ?? metadata.draft;
  const draft = draftValue === true || String(draftValue).toLowerCase() === "true";
  return {
    content,
    characterCount: content.length,
    metadata,
    draft,
    ...(sourcePath ? { sourcePath } : {}),
  };
}

export function hashPost(draft: PostDraft): string {
  return createHash("sha256").update(draft.content).digest("hex");
}
