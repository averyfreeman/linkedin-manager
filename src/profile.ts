import { AdjunctError } from "./errors.js";
import { parseMarkdownDocument } from "./markdown-document.js";
import type {
  ProfileChange,
  ProfileCollectionKind,
  ProfilePatch,
  ProfileScalarField,
  ProfileSection,
  ProfileSnapshot,
} from "./types.js";

const scalarFields = new Set<ProfileScalarField>(["headline", "about", "location", "vanityName"]);
const collectionKinds = new Set<ProfileCollectionKind>(["experience", "education", "project", "skill", "certification"]);

function headingName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}

function splitSections(body: string): ProfileSection[] {
  const sections: ProfileSection[] = [];
  const headings = [...body.matchAll(/^##\s+([^\n]+)\n/gm)];
  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    if (!heading) continue;
    const contentStart = (heading.index ?? 0) + heading[0].length;
    const contentEnd = headings[index + 1]?.index ?? body.length;
    sections.push({ heading: headingName(heading[1] ?? ""), text: body.slice(contentStart, contentEnd).trim() });
  }
  return sections;
}

function parseFields(text: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const match = /^-\s+([^:]+):\s*(.*)$/.exec(line.trim());
    if (match?.[1]) fields[match[1].trim()] = match[2]?.trim() ?? "";
  }
  return fields;
}

function subsection(text: string, name: "add" | "remove"): string {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => new RegExp(`^###\\s+${name}\\s*$`, "i").test(line.trim()));
  if (start < 0) return "";
  const end = lines.findIndex((line, index) => index > start && /^###\s+/i.test(line.trim()));
  return lines.slice(start + 1, end < 0 ? lines.length : end).join("\n").trim();
}

export function parseProfileMarkdown(markdown: string): ProfilePatch {
  const document = parseMarkdownDocument(markdown);
  const patch: ProfilePatch = {
    profile: typeof document.data.profile === "string" ? document.data.profile : "self",
    set: {},
    add: [],
    remove: [],
  };

  for (const [key, value] of Object.entries(document.data)) {
    const field = headingName(key) as ProfileScalarField;
    if (scalarFields.has(field) && typeof value === "string") patch.set[field] = value.trim();
  }

  for (const section of splitSections(document.content)) {
    if (scalarFields.has(section.heading as ProfileScalarField)) {
      patch.set[section.heading as ProfileScalarField] = section.text;
      continue;
    }
    if (!collectionKinds.has(section.heading as ProfileCollectionKind)) continue;

    const kind = section.heading as ProfileCollectionKind;
    const addFields = parseFields(subsection(section.text, "add"));
    if (Object.keys(addFields).length) patch.add.push({ kind, fields: addFields });

    const removeFields = parseFields(subsection(section.text, "remove"));
    if (removeFields.id) patch.remove.push({ kind, id: removeFields.id });
  }
  return patch;
}

export function diffProfile(snapshot: ProfileSnapshot, patch: ProfilePatch): ProfileChange[] {
  const changes: ProfileChange[] = [];
  for (const [field, after] of Object.entries(patch.set) as Array<[ProfileScalarField, string]>) {
    if (snapshot.fields[field] !== after) changes.push({ operation: "update", field, before: snapshot.fields[field], after });
  }
  for (const entry of patch.add) changes.push({ operation: "add", kind: entry.kind, fields: entry.fields });
  for (const removal of patch.remove) changes.push({ operation: "remove", kind: removal.kind, id: removal.id });
  return changes;
}

export function selectProfileChange(changes: ProfileChange[], field?: string, changeIndex?: number): ProfileChange {
  if (changeIndex !== undefined) {
    if (!Number.isInteger(changeIndex) || changeIndex < 0) throw new AdjunctError("change-index must be a non-negative integer.", { code: "INVALID_INPUT" });
    const selected = changes[changeIndex];
    if (!selected) throw new AdjunctError(`No profile change exists at index ${changeIndex}.`, { code: "INVALID_INPUT" });
    return selected;
  }
  const selected = field ? changes.filter((change) => change.field === field) : changes;
  if (selected.length !== 1) {
    throw new AdjunctError(`Expected exactly one profile change; found ${selected.length}. Select --field or --change-index.`, { code: "INVALID_INPUT" });
  }
  return selected[0] as ProfileChange;
}

export function assertProfileChange(change: ProfileChange): void {
  if (change.operation === "update" && change.field && change.after !== undefined) return;
  if (change.operation === "add" && change.kind && change.fields && Object.keys(change.fields).length > 0) return;
  if (change.operation === "remove" && change.kind && change.id) return;
  throw new AdjunctError("Profile change must be one complete update, add, or remove operation.", { code: "INVALID_INPUT" });
}

export function profileToMarkdown(snapshot: ProfileSnapshot): string {
  const lines = [
    "---",
    "profile: self",
    `capturedAt: "${snapshot.capturedAt}"`,
    `profileUrl: "${snapshot.profileUrl}"`,
    "---",
    "",
  ];
  const represented = new Set<string>();
  for (const [field, value] of Object.entries(snapshot.fields)) {
    if (value) {
      represented.add(field);
      lines.push(`## ${field}`, "", value, "");
    }
  }
  for (const [kind, entries] of Object.entries(snapshot.collections)) {
    if (!entries?.length) continue;
    represented.add(kind);
    lines.push(`## ${kind}`, "");
    for (const entry of entries) {
      lines.push("### entry", "");
      if (entry.id) lines.push(`- id: ${entry.id}`);
      for (const [key, value] of Object.entries(entry.fields)) lines.push(`- ${key}: ${value}`);
      lines.push("");
    }
  }
  for (const section of snapshot.sections) {
    if (!section.heading || represented.has(section.heading)) continue;
    lines.push(`## ${section.heading}`, "", section.text, "");
  }
  return `${lines.join("\n").trim()}\n`;
}
