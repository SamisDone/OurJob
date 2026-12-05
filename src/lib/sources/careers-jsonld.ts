import { siteDomain } from "@/lib/http/domain";
import { createPageFetcher, withRobots, type FetchPage } from "@/lib/http/pages";
import type { EmploymentType, Salary } from "@/lib/jobs/types";
import { canonicalUrl } from "@/lib/pipeline/dedupe";
import { slugMatchesCompany } from "@/lib/pipeline/discover";
import { PER_YEAR } from "@/lib/pipeline/salary";
import { decodeEntities, plainToHtml } from "./html";
import type { BoardAdapter, Posting } from "./types";

/**
 * Careers sites without a supported ATS that publish schema.org JobPosting
 * JSON-LD for search engines (docs/JOB_SOURCES.md section 3). The company's
 * "board" is its careers page: its own postings, then the job pages it links
 * to on the same host, at most 50, robots.txt honored. Coded against real
 * pages in tests/fixtures/sources/careers-jsonld/.
 */

export const MAX_JOB_PAGES = 50;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : undefined;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const isType = (o: Obj, type: string) => list(o["@type"]).some((t) => t === type);

const LD_SCRIPT = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;

/** Every JobPosting object in a page's JSON-LD, inside arrays and @graph too. A script that is not JSON is skipped. */
export function jobPostingsInHtml(html: string): Obj[] {
  const out: Obj[] = [];
  const walk = (v: unknown, depth: number): void => {
    if (depth > 4) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (!isObj(v)) return;
    if (isType(v, "JobPosting")) out.push(v);
    else if (v["@graph"]) walk(v["@graph"], depth + 1);
    // An ItemList of postings: { itemListElement: [{ item: { @type: JobPosting } }] }.
    else if (v.itemListElement)
      walk(
        list(v.itemListElement).map((e) => (isObj(e) && e.item ? e.item : e)),
        depth + 1,
      );
  };
  for (const m of html.matchAll(LD_SCRIPT)) {
    try {
      // Some sites leave raw line breaks inside JSON strings, which JSON.parse refuses.
      walk(JSON.parse(m[1].trim().replace(/[\u0000-\u001f]+/g, " ")), 0);
    } catch {
      // Not JSON: skipped.
    }
  }
  return out;
}

/** Path segments that hold job pages: /careers/{id}, /jobs/{slug}, /open-positions/{slug}. */
const JOB_SEGMENT =
  /^(?:jobs?|careers?|positions?|open-positions|openings?|open-roles|roles|vacanc(?:y|ies)|join-us|work-with-us|joinus)$/i;

/** Links on the page to job pages on the same host, in page order, without the page itself. */
export function jobLinks(html: string, pageUrl: string): string[] {
  let page: URL;
  try {
    page = new URL(pageUrl);
  } catch {
    return [];
  }
  const self = canonicalUrl(page.toString());
  const out = new Map<string, string>();
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"'#]+)/gi)) {
    let u: URL;
    try {
      u = new URL(m[1].replace(/&amp;/g, "&"), page);
    } catch {
      continue;
    }
    if (u.host !== page.host || !/^https?:$/.test(u.protocol)) continue;
    if (/\.(pdf|png|jpe?g|svg|xml|zip)$/i.test(u.pathname)) continue;
    const parts = u.pathname.split("/").filter(Boolean);
    const at = parts.findIndex((p) => JOB_SEGMENT.test(p));
    if (at < 0 || at === parts.length - 1) continue;
    u.hash = "";
    const key = canonicalUrl(u.toString());
    if (key !== self && !out.has(key)) out.set(key, u.toString());
  }
  return [...out.values()];
}

/** The posting is the company's: no hiring organization named, or one named like the company or on its domain. */
function isCompanys(o: Obj, companyName: string, domain: string | null): boolean {
  const org = list(o.hiringOrganization).find(isObj);
  const orgName = typeof o.hiringOrganization === "string" ? o.hiringOrganization : str(org?.name);
  // Without a name to compare (a bare "does it answer" check), any posting counts.
  if (!orgName || !companyName.trim()) return true;
  if (slugMatchesCompany(orgName, companyName)) return true;
  const sameAs = list(org?.sameAs ?? org?.url)
    .map(str)
    .filter((s): s is string => !!s);
  return (
    !!domain &&
    sameAs.some((s) => {
      try {
        return siteDomain(new URL(s).hostname) === domain;
      } catch {
        return false;
      }
    })
  );
}

const placeName = (v: unknown): string | undefined => str(v) ?? (isObj(v) ? str(v.name) : undefined);

/** "Austin, Texas, US" from a Place or PostalAddress. */
function addressText(v: unknown): string | undefined {
  if (typeof v === "string") return str(v);
  if (!isObj(v)) return undefined;
  const a = isObj(v.address) ? v.address : typeof v.address === "string" ? { streetAddress: v.address } : v;
  const parts = [a.addressLocality, a.addressRegion, a.addressCountry].map(placeName).filter(Boolean);
  return [...new Set(parts)].join(", ") || str(v.name);
}

const EMPLOYMENT: Record<string, EmploymentType> = {
  FULL_TIME: "full_time",
  PART_TIME: "part_time",
  CONTRACTOR: "contract",
  TEMPORARY: "temporary",
  INTERN: "internship",
};

const PERIOD: Record<string, Salary["period"]> = { YEAR: "year", MONTH: "month", DAY: "day", HOUR: "hour" };

/** baseSalary as a MonetaryAmount with a QuantitativeValue; anything else is left to the description. */
function salaryOf(v: unknown): Salary | undefined {
  const s = list(v).find(isObj);
  if (!s) return undefined;
  const currency = str(s.currency)?.toUpperCase();
  const value = isObj(s.value) ? s.value : { value: s.value };
  const period = PERIOD[str(value.unitText)?.toUpperCase() ?? ""];
  const n = (x: unknown) => {
    const v = typeof x === "number" ? x : typeof x === "string" ? Number(x.replace(/,/g, "")) : NaN;
    return Number.isFinite(v) && v > 0 ? v : undefined;
  };
  const min = n(value.minValue) ?? n(value.value);
  const max = n(value.maxValue) ?? n(value.value);
  if (!currency || !/^[A-Z]{3}$/.test(currency) || !period || (!min && !max)) return undefined;
  // A yearly figure under 1,000 or an hourly one over 1,000 is a unit mix-up, not pay.
  const yearly = (min ?? max)! * PER_YEAR[period];
  if (yearly < 1000 || yearly > 5_000_000) return undefined;
  return { min, max, currency, period, source: "structured" };
}

const dateOf = (v: unknown): Date | undefined => {
  const s = str(v);
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

/**
 * One JobPosting to a posting, or null when it has no title, has expired, or
 * dates itself in the future. `pageUrl` is the page it was found on.
 */
export function postingFromJsonLd(o: Obj, pageUrl: string, now: Date): Posting | null {
  const title = str(o.title) ?? str(o.name);
  if (!title) return null;
  const validThrough = dateOf(o.validThrough);
  if (validThrough && validThrough < now) return null;
  const posted = dateOf(o.datePosted);
  // A post date more than a day ahead is a template value, not a date.
  const postedAt = posted && posted.getTime() <= now.getTime() + 86_400_000 ? posted : undefined;

  let url = pageUrl;
  const own = str(o.url);
  if (own) {
    try {
      const u = new URL(own, pageUrl);
      if (/^https?:$/.test(u.protocol)) url = u.toString();
    } catch {
      // Keep the page.
    }
  }
  const telecommute = list(o.jobLocationType).some((t) => String(t).toUpperCase() === "TELECOMMUTE");
  const allowed = list(o.applicantLocationRequirements)
    .map(placeName)
    .filter((s): s is string => !!s);
  const addresses = list(o.jobLocation)
    .map(addressText)
    .filter((s): s is string => !!s);
  // Where a remote job's applicants may live is the requirement, not the office address.
  const locations =
    telecommute && allowed.length
      ? allowed.map((a) => `Remote, ${a}`)
      : addresses.length
        ? addresses
        : telecommute
          ? ["Remote"]
          : [];

  const description = str(o.description) ?? "";
  const html = /<[a-z][\s\S]*>/i.test(decodeEntities(description)) ? description : plainToHtml(description);

  return {
    // The address, not `identifier`: a job read from the listing one day and its own page the next stays one job.
    sourceJobId: canonicalUrl(url).slice(0, 300),
    title: decodeEntities(title)
      .replace(/<[^>]+>/g, "")
      .trim(),
    html,
    url,
    applyUrl: url,
    locations,
    hints: {
      ...(telecommute ? { workplace: "remote" as const } : {}),
      countries: telecommute && allowed.length ? allowed : undefined,
    },
    employmentType: list(o.employmentType)
      .map((t) => EMPLOYMENT[String(t).toUpperCase().replace(/[\s-]/g, "_")])
      .find(Boolean),
    postedAt,
    postedAtSource: "jsonld",
    salary: salaryOf(o.baseSalary),
    closesAt: validThrough,
  };
}

/**
 * The company's open postings from its careers page: what the page itself
 * publishes, then its job pages (at most `maxPages`). A job page's posting
 * replaces the page's summary of the same job. Throws when the careers page
 * cannot be read, so the run counts a failure.
 */
export async function fetchCareersPostings(
  fetchPage: FetchPage,
  careersUrl: string,
  companyName: string,
  now: Date,
  maxPages = MAX_JOB_PAGES,
): Promise<{ postings: Posting[]; jobPages: number }> {
  const page = await fetchPage(careersUrl);
  if (!page) throw new Error(`The careers page ${careersUrl} could not be read.`);
  const domain = siteDomain(new URL(page.url).hostname);
  const found = new Map<string, Posting>();
  const add = (html: string, url: string) => {
    for (const o of jobPostingsInHtml(html)) {
      if (!isCompanys(o, companyName, domain)) continue;
      const p = postingFromJsonLd(o, url, now);
      if (!p) continue;
      const key = canonicalUrl(p.url);
      const seen = found.get(key);
      if (!seen || p.html.length > seen.html.length) found.set(key, p);
    }
  };
  add(page.body, page.url);
  // Job pages it links to, and the pages its own postings name on the company's site (careers.acme.com).
  const self = canonicalUrl(page.url);
  const named = [...found.values()]
    .map((p) => p.url)
    .filter((u) => canonicalUrl(u) !== self && siteDomain(new URL(u).hostname) === domain);
  const links = [...new Set([...jobLinks(page.body, page.url), ...named])].slice(0, maxPages);
  let failures = 0;
  for (const link of links) {
    const res = await fetchPage(link);
    if (!res) {
      // A site that refuses three pages in a row is left alone until the next run.
      if (++failures >= 3) break;
      continue;
    }
    failures = 0;
    add(res.body, res.url);
  }
  return { postings: [...found.values()], jobPages: links.length };
}

/**
 * Whether a careers page already fetched publishes the company's postings,
 * for detection: its own JSON-LD, else up to `maxChecks` of its job pages.
 * Open roles are its postings, or its job pages when the postings are on them.
 */
export async function checkCareersPage(
  fetchPage: FetchPage,
  page: { url: string; body: string },
  companyName: string,
  now: Date,
  maxChecks = 2,
): Promise<{ postings: Posting[]; openRoles: number } | null> {
  let domain: string;
  try {
    domain = siteDomain(new URL(page.url).hostname);
  } catch {
    return null;
  }
  const read = (html: string, url: string) =>
    jobPostingsInHtml(html)
      .filter((o) => isCompanys(o, companyName, domain))
      .map((o) => postingFromJsonLd(o, url, now))
      .filter((p): p is Posting => !!p);
  const onPage = read(page.body, page.url);
  if (onPage.length) return { postings: onPage, openRoles: onPage.length };
  const links = jobLinks(page.body, page.url);
  for (const link of links.slice(0, maxChecks)) {
    const res = await fetchPage(link);
    const found = res ? read(res.body, res.url) : [];
    if (found.length) return { postings: found, openRoles: Math.min(links.length, MAX_JOB_PAGES) };
  }
  return null;
}

let pages: FetchPage | null = null;

export const careersJsonld: BoardAdapter = {
  id: "careers-jsonld",
  tier: 1,
  label: "Careers page",
  url: (slug) => slug,
  // Postings come from several pages; `fetchPostings` reads them.
  parse: () => [],
  async fetchPostings(_http, slug, now, companyName) {
    pages ??= withRobots(createPageFetcher());
    return (await fetchCareersPostings(pages, slug, companyName ?? "", now)).postings;
  },
};
