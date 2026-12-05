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
  const first = url.pathname.split("/").filter(Boolean)[0];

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
