import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { ManagerError } from "./errors.js";
import { pacingFromEnvironment, PacingPolicy, type PacingAction } from "./pacing.js";
import { assertProfileChange } from "./profile.js";
import type {
  ApplyProfileRequest,
  BrowserProvider,
  BrowserTab,
  DownloadArtifact,
  DownloadPageRequest,
  InspectProfileRequest,
  PageReview,
  ProfileApplyReceipt,
  ProfileChange,
  ProfileCollectionKind,
  ProfileEntry,
  ProfileScalarField,
  ProfileSection,
  ProfileSnapshot,
  PublishPostRequest,
  PublishReceipt,
  ReviewPageRequest,
} from "./types.js";

const LINKEDIN_ORIGIN = "https://www.linkedin.com";
const LINKEDIN_FEED_URL = `${LINKEDIN_ORIGIN}/feed/`;
const PROFILE_URL = `${LINKEDIN_ORIGIN}/in/me/`;
const MAX_REVIEW_CHARS = 25_000;
const MAX_REVIEW_LINKS = 100;

const COMPOSER_SELECTORS = [
  "button.share-box-feed-entry__trigger",
  "button[aria-label*='Start a post' i]",
  "[aria-label='Start a post']",
];
const EDITOR_SELECTORS = [
  "div.ql-editor[contenteditable='true']",
  "div[role='textbox'][contenteditable='true']",
];
const SUBMIT_SELECTORS = [
  "button.share-actions__primary-action",
  "button[aria-label='Post']",
];

const EDIT_CONFIG: Record<ProfileScalarField, { path: string; selectors: string[] }> = {
  headline: {
    path: "edit/intro/",
    selectors: ["input[aria-label*='Headline' i]", "input[id*='headline' i]", "textarea[id*='headline' i]"],
  },
  about: {
    path: "edit/about/",
    selectors: ["textarea[aria-label*='About' i]", "textarea[id*='summary' i]", "div[contenteditable='true']"],
  },
  location: {
    path: "edit/intro/",
    selectors: ["input[aria-label*='Location' i]", "input[id*='location' i]"],
  },
  vanityName: {
    path: "edit/intro/",
    selectors: ["input[aria-label*='URL' i]", "input[id*='vanity' i]", "input[id*='public' i]"],
  },
};

const ENTRY_CONFIG: Record<ProfileCollectionKind, { path: string; addSelectors: string[] }> = {
  experience: { path: "edit/experience/", addSelectors: ["button[aria-label*='Add position' i]", "button:has-text('Add position')", "button:has-text('Add')"] },
  education: { path: "edit/education/", addSelectors: ["button[aria-label*='Add education' i]", "button:has-text('Add education')", "button:has-text('Add')"] },
  project: { path: "edit/projects/", addSelectors: ["button[aria-label*='Add project' i]", "button:has-text('Add project')", "button:has-text('Add')"] },
  skill: { path: "edit/skills/", addSelectors: ["button[aria-label*='Add skill' i]", "button:has-text('Add skill')", "button:has-text('Add')"] },
  certification: { path: "edit/certifications/", addSelectors: ["button[aria-label*='Add certification' i]", "button:has-text('Add certification')", "button:has-text('Add')"] },
};

const SAVE_SELECTORS = ["button[aria-label*='Save' i]", "button:has-text('Save')"];

function isLinkedInUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "www.linkedin.com";
  } catch {
    return false;
  }
}

function clean(value: string | null | undefined): string {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

async function clickFirst(page: Page, selectors: string[], label: string, pacing?: PacingPolicy, action: PacingAction = "click"): Promise<void> {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if (await locator.count()) {
      await pacing?.wait(action);
      await locator.click();
      return;
    }
  }
  throw new ManagerError(`LinkedIn ${label} was not found in the rendered page.`, { code: "UNSUPPORTED_CONTROL" });
}

async function fillFirst(page: Page, selectors: string[], value: string, label: string, pacing?: PacingPolicy): Promise<void> {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if (await locator.count()) {
      await pacing?.wait("fill");
      await locator.fill(value);
      return;
    }
  }
  throw new ManagerError(`LinkedIn ${label} editor was not found in the rendered page.`, { code: "UNSUPPORTED_CONTROL" });
}

async function dismissBlockingDialogs(page: Page, pacing?: PacingPolicy): Promise<void> {
  const dismiss = page.locator("dialog[open] button[aria-label='Dismiss']").first();
  for (let attempt = 0; attempt < 3 && await dismiss.count(); attempt += 1) {
    await pacing?.wait("click");
    await dismiss.click();
  }
}

async function assertAuthenticated(page: Page): Promise<void> {
  if (/linkedin\.com\/(login|signup|checkpoint)\b/i.test(page.url())) {
    throw new ManagerError("LinkedIn is not authenticated in the connected Chrome profile.", { code: "AUTHENTICATION_REQUIRED" });
  }
}

async function visibleProfileFromPage(page: Page): Promise<ProfileSnapshot> {
  const extracted = await page.evaluate(() => {
    const visible = (element: Element | null): boolean => {
      if (!(element instanceof HTMLElement)) return false;
      const style = window.getComputedStyle(element);
      return style.display !== "none" && style.visibility !== "hidden" && Boolean(element.offsetWidth || element.offsetHeight || element.getClientRects().length);
    };
    const text = (element: Element | null): string => element && visible(element) ? (element.textContent ?? "").replace(/\s+/g, " ").trim() : "";
    const firstText = (selectors: string[]): string | undefined => {
      for (const selector of selectors) {
        const element = Array.from(document.querySelectorAll(selector)).find(visible);
        const value = text(element ?? null);
        if (value) return value;
      }
      return undefined;
    };
    const sectionElements = Array.from(document.querySelectorAll("main section")).filter(visible);
    const sections: ProfileSection[] = sectionElements.map((section) => ({
      heading: text(section.querySelector("h2, h3")),
      text: text(section),
    })).filter((section) => section.heading || section.text);
    const collectionKind = (heading: string): ProfileCollectionKind | undefined => {
      const normalized = heading.toLowerCase();
      if (normalized.includes("experience")) return "experience";
      if (normalized.includes("education")) return "education";
      if (normalized.includes("project")) return "project";
      if (normalized.includes("skill")) return "skill";
      if (normalized.includes("certification") || normalized.includes("license")) return "certification";
      return undefined;
    };
    const collections: Record<string, ProfileEntry[]> = {};
    const entries = Array.from(document.querySelectorAll("main [data-view-name='profile-component-entity']")).filter(visible);
    entries.forEach((entry, index) => {
      const section = entry.closest("section");
      const kind = collectionKind(text(section?.querySelector("h2, h3") ?? null));
      if (!kind) return;
      collections[kind] ??= [];
      collections[kind]?.push({
        id: entry.getAttribute("data-urn") ?? `profile-entry-${index + 1}`,
        fields: { text: text(entry) },
      });
    });
    const vanityName = window.location.pathname.match(/^\/in\/([^/]+)/i)?.[1];
    const aboutSection = sectionElements.find((section) => /^about$/i.test(text(section.querySelector("h2, h3"))));
    const aboutHeading = aboutSection?.querySelector("h2, h3");
    const about = aboutSection ? text(aboutSection).replace(text(aboutHeading ?? null), "").trim() : undefined;
    return {
      fields: {
        headline: firstText(["main .text-body-medium", "main [class*='headline' i]"]),
        about,
        location: firstText(["main .text-body-small.inline", "main [class*='location' i]"]),
        vanityName,
      },
      collections,
      sections,
    };
  });

  return {
    capturedAt: new Date().toISOString(),
    profileUrl: page.url(),
    fields: extracted.fields,
    collections: extracted.collections as ProfileSnapshot["collections"],
    sections: extracted.sections,
  };
}

export interface CdpBrowserProviderOptions {
  debugPort: number;
  tabId?: string;
  navigationTimeoutMs?: number;
  pacing?: PacingPolicy;
}

export class CdpBrowserProvider implements BrowserProvider {
  private browser?: Browser;
  private context?: BrowserContext;
  private readonly debugPort: number;
  private readonly defaultTabId?: string;
  private readonly navigationTimeoutMs: number;
  private readonly pacing: PacingPolicy;

  constructor(options: CdpBrowserProviderOptions) {
    this.debugPort = options.debugPort;
    this.defaultTabId = options.tabId;
    this.navigationTimeoutMs = options.navigationTimeoutMs ?? 15_000;
    this.pacing = options.pacing ?? pacingFromEnvironment();
  }

  async listTabs(): Promise<BrowserTab[]> {
    const context = await this.connect();
    const pages = context.pages();
    return Promise.all(pages.map(async (page, index) => ({
      id: `tab-${index}`,
      title: await page.title().catch(() => ""),
      url: page.url(),
      active: index === pages.length - 1,
      isLinkedIn: isLinkedInUrl(page.url()),
    })));
  }

  async reviewPage(input: ReviewPageRequest): Promise<PageReview> {
    await this.pacing.wait("inspect");
    const page = await this.selectLinkedInPage(input.tabId);
    await assertAuthenticated(page);
    const maxChars = Math.min(Math.max(input.maxChars ?? 12_000, 1), MAX_REVIEW_CHARS);
    const fullText = clean(await page.locator("body").innerText({ timeout: this.navigationTimeoutMs }));
    const text = fullText.slice(0, maxChars);
    const links = await page.locator("a:visible").evaluateAll((elements) => elements.map((element) => {
      const anchor = element as HTMLAnchorElement;
      return { text: (anchor.innerText ?? "").replace(/\s+/g, " ").trim(), url: anchor.href };
    }).filter((link) => link.text && link.url.startsWith("https://www.linkedin.com/")).slice(0, MAX_REVIEW_LINKS));
    const tabs = await this.listTabs();
    const tab = tabs.find((candidate) => candidate.url === page.url()) ?? tabs[0];
    if (!tab) throw new ManagerError("The selected LinkedIn tab disappeared.", { code: "NO_LINKEDIN_TAB", retryable: true });
    return {
      capturedAt: new Date().toISOString(),
      tab,
      title: await page.title(),
      url: page.url(),
      text,
      links,
      truncated: fullText.length > text.length,
    };
  }

  async downloadPage(input: DownloadPageRequest): Promise<DownloadArtifact> {
    const review = await this.reviewPage(input);
    const outputPath = path.resolve(input.outputPath);
    const content = [
      `# LinkedIn page review`,
      `capturedAt: ${review.capturedAt}`,
      `title: ${review.title}`,
      `url: ${review.url}`,
      "",
      review.text,
      "",
      "## Links",
      ...review.links.map((link) => `- [${link.text}](${link.url})`),
      "",
    ].join("\n");
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, content, "utf8");
    return {
      capturedAt: new Date().toISOString(),
      outputPath,
      bytes: Buffer.byteLength(content, "utf8"),
      sha256: createHash("sha256").update(content).digest("hex"),
      contentType: "text/plain",
      review,
    };
  }

  async inspectProfile(input: InspectProfileRequest): Promise<ProfileSnapshot> {
    await this.pacing.wait("inspect");
    const page = await this.selectLinkedInPage(input.tabId);
    await assertAuthenticated(page);
    if (!/^https:\/\/www\.linkedin\.com\/in\//i.test(page.url())) {
      await this.pacing.wait("navigate");
      await page.goto(PROFILE_URL, { waitUntil: "domcontentloaded", timeout: this.navigationTimeoutMs });
    }
    await assertAuthenticated(page);
    return visibleProfileFromPage(page);
  }

  async applyProfileChange(input: ApplyProfileRequest): Promise<ProfileApplyReceipt> {
    assertProfileChange(input.change);
    await this.pacing.wait("inspect");
    const page = await this.selectLinkedInPage(input.tabId);
    await assertAuthenticated(page);
    const change = input.change;

    if (change.operation === "update" && change.field && change.after !== undefined) {
      const config = EDIT_CONFIG[change.field];
      await this.pacing.wait("navigate");
      await page.goto(`${PROFILE_URL}${config.path}`, { waitUntil: "domcontentloaded", timeout: this.navigationTimeoutMs });
      await fillFirst(page, config.selectors, change.after, `${change.field} profile field`, this.pacing);
      await clickFirst(page, SAVE_SELECTORS, "Save button", this.pacing, "submit");
      const observed = (await visibleProfileFromPage(page)).fields[change.field] ?? "";
      if (observed !== change.after) throw new ManagerError(`LinkedIn did not verify the updated ${change.field} value.`, { code: "VERIFICATION_FAILED" });
      return { change, verified: true, observed };
    }

    if (change.operation === "add" && change.kind && change.fields) {
      const config = ENTRY_CONFIG[change.kind];
      await this.pacing.wait("navigate");
      await page.goto(`${PROFILE_URL}${config.path}`, { waitUntil: "domcontentloaded", timeout: this.navigationTimeoutMs });
      await clickFirst(page, config.addSelectors, `Add ${change.kind} button`, this.pacing);
      for (const [field, value] of Object.entries(change.fields)) {
        if (!/^[a-z][a-z0-9_-]*$/i.test(field)) throw new ManagerError(`Unsupported profile field name: ${field}`, { code: "INVALID_INPUT" });
        const key = field.replace(/[-_]/g, " ");
        await fillFirst(page, [
          `input[aria-label*='${key}' i]`,
          `textarea[aria-label*='${key}' i]`,
          `input[name*='${field}' i]`,
          `textarea[name*='${field}' i]`,
        ], value, `${change.kind} ${field}`, this.pacing);
      }
      await clickFirst(page, SAVE_SELECTORS, "Save button", this.pacing, "submit");
      const body = await page.locator("main").innerText({ timeout: this.navigationTimeoutMs });
      const verified = Object.values(change.fields).every((value) => body.includes(value));
      if (!verified) throw new ManagerError(`LinkedIn did not verify the added ${change.kind}.`, { code: "VERIFICATION_FAILED" });
      return { change, verified: true };
    }

    if (change.operation === "remove" && change.kind && change.id) {
      const config = ENTRY_CONFIG[change.kind];
      await this.pacing.wait("navigate");
      await page.goto(`${PROFILE_URL}${config.path}`, { waitUntil: "domcontentloaded", timeout: this.navigationTimeoutMs });
      await this.pacing.wait("click");
      const clicked = await page.evaluate((entryId) => {
        const row = Array.from(document.querySelectorAll<HTMLElement>("[data-urn]")).find((candidate) => candidate.getAttribute("data-urn") === entryId);
        const button = row?.querySelector<HTMLElement>("button[aria-label*='Delete' i], button[aria-label*='Remove' i]");
        button?.click();
        return Boolean(button);
      }, change.id);
      if (!clicked) throw new ManagerError(`LinkedIn profile ${change.kind} entry '${change.id}' was not found.`, { code: "UNSUPPORTED_CONTROL" });
      await clickFirst(page, SAVE_SELECTORS, "Save button", this.pacing, "submit");
      const remaining = await page.evaluate((entryId) => Array.from(document.querySelectorAll("[data-urn]")).some((candidate) => candidate.getAttribute("data-urn") === entryId), change.id);
      if (remaining) throw new ManagerError(`LinkedIn did not verify removal of ${change.kind} '${change.id}'.`, { code: "VERIFICATION_FAILED" });
      return { change, verified: true };
    }

    throw new ManagerError("Invalid or incomplete LinkedIn profile change.", { code: "INVALID_INPUT" });
  }

  async publishPost(input: PublishPostRequest): Promise<PublishReceipt> {
    if (input.draft.draft) throw new ManagerError("The post is marked Draft and will not be published.", { code: "INVALID_INPUT" });
    await this.pacing.wait("inspect");
    const page = await this.selectLinkedInPage(input.tabId);
    await assertAuthenticated(page);
    if (!page.url().includes("linkedin.com/feed")) {
      await this.pacing.wait("navigate");
      await page.goto(LINKEDIN_FEED_URL, { waitUntil: "domcontentloaded", timeout: this.navigationTimeoutMs });
    }
    await assertAuthenticated(page);
    await dismissBlockingDialogs(page, this.pacing);
    await clickFirst(page, COMPOSER_SELECTORS, "post composer", this.pacing);
    let editorSelector: string | undefined;
    for (const selector of EDITOR_SELECTORS) {
      try {
        await page.waitForSelector(selector, { state: "visible", timeout: 5_000 });
        editorSelector = selector;
        break;
      } catch {
        // Try the next supported rendered editor shape.
      }
    }
    if (!editorSelector) throw new ManagerError("LinkedIn post editor was not found in the rendered page.", { code: "UNSUPPORTED_CONTROL" });
    await this.pacing.wait("click");
    await page.locator(editorSelector).click();
    await this.pacing.wait("fill");
    await page.keyboard.insertText(input.draft.content);
    await clickFirst(page, SUBMIT_SELECTORS, "post button", this.pacing, "submit");
    await page.waitForSelector("div[role='dialog']", { state: "hidden", timeout: this.navigationTimeoutMs });
    return {
      verified: true,
      contentSha256: createHash("sha256").update(input.draft.content).digest("hex"),
    };
  }

  async dispose(): Promise<void> {
    await this.browser?.close({ reason: "disconnect from user-owned Chrome" }).catch(() => undefined);
    this.browser = undefined;
    this.context = undefined;
  }

  private async connect(): Promise<BrowserContext> {
    if (this.context) return this.context;
    try {
      this.browser = await chromium.connectOverCDP(`http://127.0.0.1:${this.debugPort}`);
      this.context = this.browser.contexts()[0];
      if (!this.context) throw new Error("Chrome has no browser context available.");
      return this.context;
    } catch (error) {
      if (error instanceof ManagerError) throw error;
      throw new ManagerError(`Could not connect to Chrome CDP on port ${this.debugPort}.`, { code: "BROWSER_FAILURE", retryable: true, cause: error });
    }
  }

  private async selectLinkedInPage(requestedTabId?: string): Promise<Page> {
    const context = await this.connect();
    const pages = context.pages();
    const tabId = requestedTabId ?? this.defaultTabId;
    let page: Page | undefined;
    if (tabId) {
      const match = /^tab-(\d+)$/.exec(tabId);
      page = match ? pages[Number(match[1])] : pages.find((candidate) => candidate.url() === tabId);
      if (!page) throw new ManagerError(`LinkedIn tab '${tabId}' was not found.`, { code: "AMBIGUOUS_TAB" });
    } else {
      const linkedInPages = pages.filter((candidate) => isLinkedInUrl(candidate.url()));
      if (linkedInPages.length === 0) throw new ManagerError("No open LinkedIn tab was found in the connected Chrome session.", { code: "NO_LINKEDIN_TAB", retryable: true });
      if (linkedInPages.length > 1) throw new ManagerError("More than one LinkedIn tab is open; pass --tab-id to select one.", { code: "AMBIGUOUS_TAB" });
      page = linkedInPages[0];
    }
    if (!page || !isLinkedInUrl(page.url())) throw new ManagerError("The selected tab is not an HTTPS LinkedIn page.", { code: "INVALID_INPUT" });
    page.setDefaultTimeout(this.navigationTimeoutMs);
    return page;
  }
}

export interface MemoryBrowserProviderOptions {
  tabs?: BrowserTab[];
  page?: PageReview;
  profile?: ProfileSnapshot;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

const defaultMemoryTab: BrowserTab = {
  id: "tab-0",
  title: "LinkedIn",
  url: "https://www.linkedin.com/in/me/",
  active: true,
  isLinkedIn: true,
};

export class MemoryBrowserProvider implements BrowserProvider {
  readonly appliedChanges: ProfileChange[] = [];
  readonly publishedPosts: string[] = [];
  readonly downloadedPaths: string[] = [];
  private readonly tabs: BrowserTab[];
  private readonly page: PageReview;
  private readonly profile: ProfileSnapshot;

  constructor(options: MemoryBrowserProviderOptions = {}) {
    this.tabs = clone(options.tabs ?? [defaultMemoryTab]);
    this.page = clone(options.page ?? {
      capturedAt: "2026-01-01T00:00:00.000Z",
      tab: defaultMemoryTab,
      title: "LinkedIn",
      url: defaultMemoryTab.url,
      text: "Visible LinkedIn page",
      links: [],
      truncated: false,
    });
    this.profile = clone(options.profile ?? {
      capturedAt: "2026-01-01T00:00:00.000Z",
      profileUrl: defaultMemoryTab.url,
      fields: { headline: "Existing headline", about: "Existing about" },
      collections: {},
      sections: [],
    });
  }

  async listTabs(): Promise<BrowserTab[]> {
    return clone(this.tabs);
  }

  async reviewPage(input: ReviewPageRequest): Promise<PageReview> {
    const tab = input.tabId ? this.tabs.find((candidate) => candidate.id === input.tabId) : this.tabs.find((candidate) => candidate.isLinkedIn);
    if (!tab) throw new ManagerError("Memory provider could not find the requested LinkedIn tab.", { code: "NO_LINKEDIN_TAB" });
    const maxChars = Math.min(Math.max(input.maxChars ?? 12_000, 1), MAX_REVIEW_CHARS);
    return { ...clone(this.page), tab: clone(tab), text: this.page.text.slice(0, maxChars), truncated: this.page.text.length > maxChars };
  }

  async downloadPage(input: DownloadPageRequest): Promise<DownloadArtifact> {
    const review = await this.reviewPage(input);
    const content = `${review.title}\n${review.url}\n\n${review.text}\n`;
    await mkdir(path.dirname(path.resolve(input.outputPath)), { recursive: true });
    await writeFile(path.resolve(input.outputPath), content, "utf8");
    this.downloadedPaths.push(path.resolve(input.outputPath));
    return {
      capturedAt: new Date().toISOString(),
      outputPath: path.resolve(input.outputPath),
      bytes: Buffer.byteLength(content),
      sha256: createHash("sha256").update(content).digest("hex"),
      contentType: "text/plain",
      review,
    };
  }

  async inspectProfile(_input: InspectProfileRequest): Promise<ProfileSnapshot> {
    return clone(this.profile);
  }

  async applyProfileChange(input: ApplyProfileRequest): Promise<ProfileApplyReceipt> {
    assertProfileChange(input.change);
    const change = clone(input.change);
    if (change.operation === "update" && change.field && change.after !== undefined) this.profile.fields[change.field] = change.after;
    if (change.operation === "add" && change.kind && change.fields) {
      this.profile.collections[change.kind] ??= [];
      this.profile.collections[change.kind]?.push({ fields: clone(change.fields) });
    }
    if (change.operation === "remove" && change.kind && change.id) {
      this.profile.collections[change.kind] = (this.profile.collections[change.kind] ?? []).filter((entry) => entry.id !== change.id);
    }
    this.appliedChanges.push(change);
    return { change, verified: true, ...(change.after !== undefined ? { observed: change.after } : {}) };
  }

  async publishPost(input: PublishPostRequest): Promise<PublishReceipt> {
    this.publishedPosts.push(input.draft.content);
    return { verified: true, contentSha256: createHash("sha256").update(input.draft.content).digest("hex"), publishedUrl: "https://www.linkedin.com/feed/update/memory" };
  }
}
