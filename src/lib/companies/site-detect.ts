import { siteDomain } from "@/lib/http/domain";
import { robotsAllows } from "@/lib/http/robots";
import { slugMatchesCompany } from "@/lib/pipeline/discover";
import { boardsInHtml, detectAtsFromUrl, type DetectedBoard } from "@/lib/sources/detect";
import type { AtsType, Posting } from "@/lib/sources/types";

/**
 * A company's website or careers URL to its job board (docs/JOB_SOURCES.md
 * section 3, steps 1 to 4):
 * 1. the URL itself names a board;
 * 2. the careers page, the home page, /careers or /jobs links to, embeds or
 *    redirects to one (robots.txt is honored);
 * 3. else up to 6 probes: slugs from the domain and the name on Greenhouse,
 *    Lever and Ashby, where a board with postings is a candidate;
 * 4. a board the company's own site names is confirmed; a probed one only when
 *    its postings link to or mention the company's domain;
 * 5. else a page from step 2 that publishes the company's JobPosting JSON-LD,
 *    itself or on the job pages it links to, is read as a careers-jsonld board.
 */

export type SiteInput = { name: string; website?: string | null; careersUrl?: string | null };

export type SiteBoard = {
  board: DetectedBoard;
  via: "url" | "page" | "probe";
  /** The board is the company's own (step 4); unconfirmed boards wait for the Companies screen. */
  verified: boolean;
  /** The page or API URL that showed it. */
  evidence: string;
  /** Postings on the board when it was checked (the first page of a paged board). */
  openRoles: number;
};

export type SiteDeps = {
  /** GET a page on the company's site: the final URL after redirects and the body, or null on any failure. */
  fetchPage(url: string): Promise<{ url: string; body: string } | null>;
  /** GET a board's public API: its postings (maybe none), or null when there is no such board. */
  probeBoard(board: DetectedBoard): Promise<Posting[] | null>;
  /** At most this many board probes (6). */
  maxProbes?: number;
  /** Step 5: whether a fetched page publishes the company's postings, and how many roles it has. */
  checkCareersPage?(page: { url: string; body: string }, companyName: string): Promise<{ openRoles: number } | null>;
};

const PROBE_ATS: AtsType[] = ["greenhouse", "lever", "ashby"];

const httpUrl = (raw: string | null | undefined): URL | null => {
  if (!raw) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
};

export { siteDomain };

/** Slugs a company plausibly uses on an ATS, most likely first: "acmelabs" from acmelabs.io, then "acmelabs" and "acme-labs" from Acme Labs. */
export function probeSlugs(name: string, domain: string | null): string[] {
  const out: string[] = [];
  const add = (s: string) => {
    const slug = s.toLowerCase();
    if (/^[a-z0-9][a-z0-9-]{1,59}$/.test(slug) && !out.includes(slug)) out.push(slug);
  };
  // A domain unlike the name (an acquired company's site now on the buyer's domain) names someone else's board.
  if (domain && slugMatchesCompany(domain.split(".")[0], name)) add(domain.split(".")[0]);
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(inc|llc|ltd|gmbh|bv|corp|co)\b\.?/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  add(words.join(""));
  add(words.join("-"));
  return out;
}

const named = (slug: string, name: string, domain: string | null) =>
  slugMatchesCompany(slug, name) || (!!domain && slugMatchesCompany(slug, domain.split(".")[0]));

/** The board named after the company, else the only one the page names. */
const pick = (found: { board: DetectedBoard; count: number }[], name: string, domain: string | null) =>
  found.find((f) => named(f.board.slug, name, domain)) ?? (found.length === 1 ? found[0] : undefined);

export async function detectBoardForSite(input: SiteInput, deps: SiteDeps): Promise<SiteBoard | null> {
  const careers = httpUrl(input.careersUrl);
  const website = httpUrl(input.website);

  // A link can outlive its board (the directory has stale careers URLs): a board counts only if its API answers.
  const checked = new Map<string, number | null>();
  /** The board's open roles, or null when it does not answer. */
  const roles = async (board: DetectedBoard) => {
    const key = `${board.ats}:${board.slug.toLowerCase()}`;
    if (!checked.has(key)) checked.set(key, (await deps.probeBoard(board))?.length ?? null);
    return checked.get(key)!;
  };

  // 1. The URL itself.
  for (const u of [careers, website]) {
    const board = u && detectAtsFromUrl(u.toString());
    const openRoles = board ? await roles(board) : null;
    if (board && openRoles !== null) return { board, via: "url", verified: true, evidence: u.toString(), openRoles };
  }

  const own = website ?? careers;
  const domain = own ? siteDomain(own.hostname) : null;

  // 2. Pages on the company's own site, careers page first.
  const pages: URL[] = [];
  const addPage = (u: URL | null) => {
    if (u && !pages.some((p) => p.toString() === u.toString())) pages.push(u);
  };
  addPage(careers);
  addPage(website);
  if (website) {
    addPage(new URL("/careers", website.origin));
    addPage(new URL("/jobs", website.origin));
  }
  const robots = new Map<string, string>();
  const read: { url: string; body: string }[] = [];
  for (const page of pages) {
    if (!robots.has(page.origin))
      robots.set(page.origin, (await deps.fetchPage(new URL("/robots.txt", page.origin).toString()))?.body ?? "");
    if (!robotsAllows(robots.get(page.origin)!, page.pathname + page.search)) continue;
    const res = await deps.fetchPage(page.toString());
    if (!res) continue;
    read.push(res);
    const redirected = detectAtsFromUrl(res.url);
    const redirectedRoles = redirected ? await roles(redirected) : null;
    if (redirected && redirectedRoles !== null)
      return { board: redirected, via: "page", verified: true, evidence: page.toString(), openRoles: redirectedRoles };
    const found = pick(boardsInHtml(res.body), input.name, domain);
    const foundRoles = found ? await roles(found.board) : null;
    if (found && foundRoles !== null)
      return {
        openRoles: foundRoles,
        board: found.board,
        via: "page",
        // Its own page names it; a board under another name ("Pear-VC") waits for confirmation.
        verified: named(found.board.slug, input.name, domain),
        evidence: res.url,
      };
  }

  // 3 and 4. Probes, confirmed by the company's domain in the postings.
  const maxProbes = deps.maxProbes ?? 6;
  let probes = 0;
  let candidate: SiteBoard | null = null;
  probing: for (const slug of probeSlugs(input.name, domain).slice(0, 2))
    for (const ats of PROBE_ATS) {
      if (probes++ >= maxProbes) break probing;
      const board = { ats, slug };
      const postings = await deps.probeBoard(board);
      if (!postings?.length) continue;
      const confirmed =
        !!domain && postings.some((p) => [p.url, p.applyUrl, p.html].some((s) => s?.toLowerCase().includes(domain)));
      const hit: SiteBoard = {
        board,
        via: "probe",
        verified: confirmed,
        evidence: `${ats}:${slug}`,
        openRoles: postings.length,
      };
      if (confirmed) return hit;
      candidate ??= hit;
    }

  // 5. The company's own careers page with JobPosting data beats a board only named like it.
  if (deps.checkCareersPage)
    for (const res of read) {
      const found = await deps.checkCareersPage(res, input.name);
      if (found)
        return {
          board: { ats: "careers-jsonld", slug: res.url },
          via: "page",
          verified: true,
          evidence: res.url,
          openRoles: found.openRoles,
        };
    }
  return candidate;
}
