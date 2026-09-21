import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createInterface } from "node:readline/promises";
import { Command, CommanderError } from "commander";
import { AdjunctError, toAdjunctError } from "./errors.js";
import { FileOperationJournal } from "./journal.js";
import { pacingFromEnvironment, parsePacingProfile, PacingPolicy } from "./pacing.js";
import { parsePostMarkdown } from "./post.js";
import { parseProfileMarkdown, profileToMarkdown, selectProfileChange } from "./profile.js";
import { CdpBrowserProvider } from "./provider.js";
import { LinkedInAdjunct } from "./service.js";
import type { ProfileChange } from "./types.js";

export interface CliRuntime {
  service?: LinkedInAdjunct;
  output?: NodeJS.WritableStream;
  error?: NodeJS.WritableStream;
}

interface RootOptions {
  debugPort: string;
  tabId?: string;
  json: boolean;
  yes: boolean;
  dryRun: boolean;
  journal: string;
  maxChars: string;
  pacing: string;
  pacingMinMs?: string;
  pacingMaxMs?: string;
}

function streamWrite(stream: NodeJS.WritableStream, value: string): void {
  stream.write(value);
}

function emit(runtime: CliRuntime, root: RootOptions, value: unknown): void {
  const output = runtime.output ?? process.stdout;
  const text = typeof value === "string" ? value : JSON.stringify(value, null, root.json ? 0 : 2);
  streamWrite(output, `${text}\n`);
}

function emitError(runtime: CliRuntime, value: unknown): void {
  const error = runtime.error ?? process.stderr;
  streamWrite(error, `${JSON.stringify(value, null, 2)}\n`);
}

function tabIdFor(root: RootOptions, commandTabId?: string): string | undefined {
  return commandTabId ?? root.tabId;
}

function confirmFor(root: RootOptions, commandYes?: boolean): boolean {
  return commandYes ?? root.yes;
}

async function manualStepPrompt(action: string): Promise<void> {
  if (!process.stdin.isTTY) {
    throw new AdjunctError(`Manual pacing requires an interactive terminal before '${action}'.`, { code: "STEP_CONFIRMATION_REQUIRED" });
  }
  const readline = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await readline.question(`LinkedIn adjunct step '${action}'. Continue? [y/N] `);
    if (answer.trim().toLowerCase() !== "y") {
      throw new AdjunctError(`Manual pacing stopped before '${action}'.`, { code: "STEP_CONFIRMATION_REQUIRED" });
    }
  } finally {
    readline.close();
  }
}

export function createProgram(runtime: CliRuntime = {}): { program: Command; dispose: () => Promise<void> } {
  const program = new Command();
  let service = runtime.service;
  let provider: CdpBrowserProvider | undefined;

  const getRoot = (): RootOptions => program.opts() as RootOptions;
  const getService = (): LinkedInAdjunct => {
    if (service) return service;
    const root = getRoot();
    const profile = parsePacingProfile(root.pacing);
    provider = new CdpBrowserProvider({
      debugPort: Number(root.debugPort),
      ...(root.tabId ? { tabId: root.tabId } : {}),
      pacing: new PacingPolicy({
        profile,
        ...(root.pacingMinMs ? { minActionDelayMs: Number(root.pacingMinMs) } : {}),
        ...(root.pacingMaxMs ? { maxActionDelayMs: Number(root.pacingMaxMs) } : {}),
        ...(profile === "manual" ? { onManualStep: manualStepPrompt } : {}),
      }),
    });
    const journal = new FileOperationJournal(path.resolve(root.journal));
    service = new LinkedInAdjunct(provider, journal, {
      ...(root.tabId ? { defaultTabId: root.tabId } : {}),
      defaultMaxChars: Number(root.maxChars),
    });
    return service;
  };

  program
    .name("linkedin-adjunct")
    .description("User-approved LinkedIn work through an authenticated, visible browser tab")
    .version("0.1.0")
    .option("-d, --debug-port <port>", "Chrome CDP port", process.env.LINKEDIN_DEBUG_PORT ?? "9222")
    .option("--tab-id <id>", "Selected LinkedIn tab ID, such as tab-0")
    .option("--json", "Emit compact JSON output", false)
    .option("-y, --yes", "Confirm the requested mutation", false)
    .option("--dry-run", "Force a mutation plan even when --yes is present", false)
    .option("--journal <path>", "Operation journal path", process.env.LINKEDIN_ADJUNCT_JOURNAL ?? ".linkedin-adjunct/operations.jsonl")
    .option("--max-chars <count>", "Maximum visible page characters", "12000")
    .option("--pacing <profile>", "Action pacing: off, standard, cautious, or manual", process.env.LINKEDIN_PACING_PROFILE ?? pacingFromEnvironment().profile)
    .option("--pacing-min-ms <milliseconds>", "Override the minimum inter-action delay", process.env.LINKEDIN_PACING_MIN_MS)
    .option("--pacing-max-ms <milliseconds>", "Override the maximum inter-action delay", process.env.LINKEDIN_PACING_MAX_MS)
    .showHelpAfterError()
    .exitOverride();

  const session = program.command("session").description("Inspect the connected browser session");
  session.command("tabs")
    .description("List open tabs and identify LinkedIn tabs")
    .action(async () => {
      const root = getRoot();
      emit(runtime, root, await getService().listTabs());
    });
  session.command("status")
    .description("Report whether the local browser session exposes LinkedIn tabs")
    .action(async () => {
      const root = getRoot();
      const tabs = await getService().listTabs();
      emit(runtime, root, { connected: true, linkedInTabs: tabs.filter((tab) => tab.isLinkedIn).length, tabs });
    });

  const page = program.command("page").description("Review or download the selected visible LinkedIn page");
  page.command("review")
    .description("Read bounded visible text and same-site links without mutating the page")
    .option("--tab-id <id>", "Override the selected tab")
    .option("--max-chars <count>", "Maximum visible characters")
    .action(async (options: { tabId?: string; maxChars?: string }) => {
      const root = getRoot();
      emit(runtime, root, await getService().reviewPage({
        ...(tabIdFor(root, options.tabId) ? { tabId: tabIdFor(root, options.tabId) } : {}),
        ...(options.maxChars ? { maxChars: Number(options.maxChars) } : {}),
      }));
    });
  page.command("download")
    .description("Save a bounded visible-page review to a local path after confirmation")
    .requiredOption("-o, --output <path>", "Destination path")
    .option("--tab-id <id>", "Override the selected tab")
    .option("--max-chars <count>", "Maximum visible characters")
    .option("-y, --yes", "Confirm the local file write")
    .option("--idempotency-key <key>", "Stable retry key")
    .action(async (options: { output: string; tabId?: string; maxChars?: string; yes?: boolean; idempotencyKey?: string }) => {
      const root = getRoot();
      emit(runtime, root, await getService().downloadPage({
        outputPath: options.output,
        ...(tabIdFor(root, options.tabId) ? { tabId: tabIdFor(root, options.tabId) } : {}),
        ...(options.maxChars ? { maxChars: Number(options.maxChars) } : {}),
      }, {
        confirm: confirmFor(root, options.yes),
        dryRun: root.dryRun || !confirmFor(root, options.yes),
        ...(tabIdFor(root, options.tabId) ? { tabId: tabIdFor(root, options.tabId) } : {}),
        ...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
      }));
    });

  const profile = program.command("profile").description("Inspect, diff, and safely edit the authenticated member profile");
  profile.command("inspect")
    .description("Capture the visible profile as JSON or Markdown")
    .option("-f, --format <format>", "json or markdown", "json")
    .option("-o, --output <path>", "Write the rendered profile to a file")
    .option("--tab-id <id>", "Override the selected tab")
    .action(async (options: { format: string; output?: string; tabId?: string }) => {
      const root = getRoot();
      if (options.format !== "json" && options.format !== "markdown") throw new AdjunctError("--format must be json or markdown.", { code: "INVALID_INPUT" });
      const snapshot = await getService().inspectProfile(tabIdFor(root, options.tabId));
      const rendered = options.format === "markdown" ? profileToMarkdown(snapshot) : JSON.stringify(snapshot, null, 2);
      if (options.output) {
        const outputPath = path.resolve(options.output);
        await writeFile(outputPath, `${rendered}\n`, "utf8");
        emit(runtime, root, { outputPath, format: options.format, capturedAt: snapshot.capturedAt });
      } else {
        emit(runtime, root, options.format === "markdown" ? rendered : snapshot);
      }
    });
  profile.command("diff")
    .description("Compare a Markdown profile patch with the current visible profile")
    .requiredOption("-f, --file <path>", "Markdown profile patch")
    .option("--tab-id <id>", "Override the selected tab")
    .action(async (options: { file: string; tabId?: string }) => {
      const root = getRoot();
      const patch = parseProfileMarkdown(await readFile(options.file, "utf8"));
      emit(runtime, root, await getService().diffProfile(patch, tabIdFor(root, options.tabId)));
    });
  profile.command("apply")
    .description("Preview or apply exactly one selected profile change")
    .requiredOption("-f, --file <path>", "Markdown profile patch")
    .option("--field <field>", "Select one scalar field change")
    .option("--change-index <index>", "Select one diff change by index")
    .option("-y, --yes", "Confirm the selected profile mutation")
    .option("--idempotency-key <key>", "Stable retry key")
    .option("--tab-id <id>", "Override the selected tab")
    .action(async (options: { file: string; field?: string; changeIndex?: string; yes?: boolean; idempotencyKey?: string; tabId?: string }) => {
      const root = getRoot();
      if (options.field && options.changeIndex !== undefined) throw new AdjunctError("Use either --field or --change-index, not both.", { code: "INVALID_INPUT" });
      const patch = parseProfileMarkdown(await readFile(options.file, "utf8"));
      const diff = await getService().diffProfile(patch, tabIdFor(root, options.tabId));
      const selected = selectProfileChange(diff.changes, options.field, options.changeIndex === undefined ? undefined : Number(options.changeIndex));
      emit(runtime, root, {
        selected,
        outcome: await getService().applyProfileChange(selected, {
          confirm: confirmFor(root, options.yes),
          dryRun: root.dryRun || !confirmFor(root, options.yes),
          ...(tabIdFor(root, options.tabId) ? { tabId: tabIdFor(root, options.tabId) } : {}),
          ...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
        }),
      });
    });

  const post = program.command("post").description("Preview and publish Markdown posts");
  post.command("preview")
    .description("Parse, transform, and validate a Markdown post without publishing")
    .requiredOption("-f, --file <path>", "Markdown post")
    .action(async (options: { file: string }) => {
      const root = getRoot();
      const draft = parsePostMarkdown(await readFile(options.file, "utf8"), options.file);
      emit(runtime, root, getService().previewPost(draft));
    });
  post.command("publish")
    .description("Publish one validated Markdown post after explicit confirmation")
    .requiredOption("-f, --file <path>", "Markdown post")
    .option("-y, --yes", "Confirm publication")
    .option("--tab-id <id>", "Override the selected tab")
    .option("--idempotency-key <key>", "Stable retry key")
    .action(async (options: { file: string; yes?: boolean; tabId?: string; idempotencyKey?: string }) => {
      const root = getRoot();
      const draft = parsePostMarkdown(await readFile(options.file, "utf8"), options.file);
      emit(runtime, root, await getService().publishPost(draft, {
        confirm: confirmFor(root, options.yes),
        dryRun: root.dryRun || !confirmFor(root, options.yes),
        ...(tabIdFor(root, options.tabId) ? { tabId: tabIdFor(root, options.tabId) } : {}),
        ...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
      }));
    });

  const operation = program.command("operation").description("Inspect journaled operation records");
  operation.command("show")
    .description("Show one operation by ID")
    .argument("<id>", "Operation ID")
    .action(async (id: string) => {
      emit(runtime, getRoot(), await getService().getOperation(id));
    });

  program.action(() => {
    program.outputHelp();
  });

  return {
    program,
    dispose: async () => {
      await provider?.dispose();
    },
  };
}

export async function runCli(argv: string[] = process.argv.slice(2), runtime: CliRuntime = {}): Promise<number> {
  const context = createProgram(runtime);
  try {
    await context.program.parseAsync(["node", "linkedin-adjunct", ...argv]);
    return 0;
  } catch (error) {
    if (error instanceof CommanderError) return error.exitCode;
    const adjunctError = toAdjunctError(error);
    emitError(runtime, {
      error: {
        code: adjunctError.code,
        message: adjunctError.message,
        retryable: adjunctError.retryable,
        ...(adjunctError.details ? { details: adjunctError.details } : {}),
      },
    });
    return adjunctError.exitCode;
  } finally {
    await context.dispose();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().then((code) => {
    process.exitCode = code;
  });
}
