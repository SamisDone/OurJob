import type { AtsType } from "./types";

/**
 * A URL to the company job board it belongs to (docs/JOB_SOURCES.md section 3,
 * step 1): job pages, apply links and board pages on the six supported ATSs.
 * Only the URL is read here; nothing is fetched.
 */

export type DetectedBoard = { ats: AtsType; slug: string };

/** Path words that are part of the ATS's own site, never a company. */
const NOT_A_SLUG = new Set([
  "embed",
  "api",
  "v1",
  "j",
  "jobs",
  "job",
  "o",
  "careers",
  "apply",
  "static",
  "assets",
  "en",
]);

const ok = (ats: AtsType, slug: string | undefined | null): DetectedBoard | null => {
  let s: string;
  try {
    s = decodeURIComponent((slug ?? "").trim());
  } catch {
    return null;
  }
  if (!s || NOT_A_SLUG.has(s.toLowerCase()) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(s)) return null;
  return { ats, slug: s };
};

export function detectAtsFromUrl(raw: string): DetectedBoard | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  const first = parts[0];

  // The public APIs that careers pages call from their own scripts.
  if (host === "boards-api.greenhouse.io" && parts[0] === "v1" && parts[1] === "boards")
    return ok("greenhouse", parts[2]);
  if ((host === "api.lever.co" || host === "api.eu.lever.co") && parts[0] === "v0" && parts[1] === "postings")
    return host === "api.lever.co" ? ok("lever", parts[2]) : null;
  if (host === "api.ashbyhq.com" && parts[0] === "posting-api" && parts[1] === "job-board")
    return ok("ashby", parts[2]);

  // boards.greenhouse.io/{token}, job-boards.greenhouse.io/{token}, the .eu. hosts, and the embed (?for={token}).
  if (/^(job-)?boards(\.eu)?\.greenhouse\.io$/.test(host)) {
    if (first === "embed") return ok("greenhouse", url.searchParams.get("for"));
    return ok("greenhouse", first);
  }
  // jobs.lever.co/{site}. EU boards (jobs.eu.lever.co) need api.eu.lever.co, which the adapter does not call.
  if (host === "jobs.lever.co") return ok("lever", first);
  if (host === "jobs.ashbyhq.com") return ok("ashby", first);
  // apply.workable.com/{account}; apply.workable.com/j/{shortcode} names no account.
  if (host === "apply.workable.com") return ok("workable", first);
  if (host === "jobs.smartrecruiters.com" || host === "careers.smartrecruiters.com")
    return ok("smartrecruiters", first);
  const recruitee = /^([a-z0-9-]+)\.recruitee\.com$/.exec(host);
  if (recruitee && recruitee[1] !== "www" && recruitee[1] !== "api") return ok("recruitee", recruitee[1]);
  return null;
}

/** Hosts whose URLs can name a board; anything else in a page is skipped quickly. */
const BOARD_URL =
  /(?:https?:)?\/\/(?:(?:job-)?boards(?:\.eu)?\.greenhouse\.io|boards-api\.greenhouse\.io|jobs\.lever\.co|api\.lever\.co|jobs\.ashbyhq\.com|api\.ashbyhq\.com|apply\.workable\.com|(?:jobs|careers)\.smartrecruiters\.com|[a-z0-9-]+\.recruitee\.com)[^\s"'<>()\\]*/gi;

/**
 * Every supported board a page links to or loads (links, embed scripts, API
 * calls in inline scripts), most mentioned first. JOB_SOURCES.md section 3, step 2.
 */
export function boardsInHtml(html: string): { board: DetectedBoard; count: number }[] {
  const counts = new Map<string, { board: DetectedBoard; count: number }>();
  // JSON inside inline scripts writes "https:\/\/jobs.lever.co\/acme".
  for (const m of html.replace(/\\\//g, "/").matchAll(BOARD_URL)) {
    const raw = m[0]
      .replace(/&amp;/gi, "&")
      .replace(/^\/\//, "https://")
      .replace(/^http:/i, "https:");
    const board = detectAtsFromUrl(raw);
    if (!board) continue;
    const key = `${board.ats}:${board.slug.toLowerCase()}`;
    const seen = counts.get(key);
    if (seen) seen.count++;
    else counts.set(key, { board, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}

/** The ATS's name as people know it. */
export const ATS_NAME: Record<AtsType, string> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  workable: "Workable",
  smartrecruiters: "SmartRecruiters",
  recruitee: "Recruitee",
  "careers-jsonld": "Careers page",
};

/** The board's public page, for a person to check it is the company's. */
export function boardPageUrl({ ats, slug }: DetectedBoard): string {
  const s = encodeURIComponent(slug);
  switch (ats) {
    case "greenhouse":
      return `https://job-boards.greenhouse.io/${s}`;
    case "lever":
      return `https://jobs.lever.co/${s}`;
    case "ashby":
      return `https://jobs.ashbyhq.com/${s}`;
    case "workable":
      return `https://apply.workable.com/${s}`;
    case "smartrecruiters":
      return `https://jobs.smartrecruiters.com/${s}`;
    case "recruitee":
      return `https://${s}.recruitee.com`;
    case "careers-jsonld":
      return slug;
  }
}
