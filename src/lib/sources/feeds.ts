import { z } from "zod";
import type { PoliteClient } from "@/lib/http/polite";
import type { Salary } from "@/lib/jobs/types";
import { canonicalUrl } from "@/lib/pipeline/dedupe";
import { locate } from "@/lib/pipeline/location";
import { parseSalaryText } from "@/lib/pipeline/salary";
import { employmentType, remotePhraseInTitle } from "./boards";
import { DOMParser } from "linkedom";
import { detectAtsFromUrl } from "./detect";
import { decodeEntities, htmlToText, sanitizeHtml } from "./html";
import type { NormalizedJob } from "./types";

/**
 * Tier 2: remote job boards through their official APIs and feeds, coded
 * against real responses in tests/fixtures/sources/<board>/. Their terms
 * (DECISIONS.md, 2026-11-03 and 2026-12-05): name the board and link to its
 * page for the job; Apply goes to the link they give, unchanged; never pass the
 * jobs on to other boards or Google Jobs; call rarely (Remotive at most 4 times
 * a day, Jobicy at most once an hour, Himalayas refreshes daily, the others once
 * a run).
 */

export type FeedId =
  "himalayas" | "remotive" | "jobicy" | "remoteok" | "arbeitnow" | "weworkremotely" | "hackernews" | "jsearch";

/** One search for a tier 3 aggregator: a title people want, in a country one of them lives in. */
export type FeedSearch = { title: string; country?: string };

export type FeedContext = {
  http: PoliteClient;
  /** ISO countries of the people the run is for; Himalayas searches jobs open in each. */
  countries: string[];
  now: Date;
  /** Titles and countries of the people the run is for, for sources searched by query (tier 3). */
  searches?: FeedSearch[];
  /** Keys for tier 3 sources; a source without its key is skipped. */
  keys?: { jsearch?: { apiKey: string; host: string } };
};

export type FeedAdapter = {
  id: FeedId;
  tier: 2 | 3;
  /** False when the source cannot run (no key). */
  enabled?(ctx: FeedContext): boolean;
  /** Board name for the source line and attribution. */
  label: string;
  fetch(ctx: FeedContext): Promise<NormalizedJob[]>;
};

const DAY = 86_400_000;
const FRESH_DAYS = 7;
const PER_YEAR: Record<Salary["period"], number> = { year: 1, month: 12, day: 260, hour: 2080 };

/** Pay the board states in fields. Converted to yearly USD only when it is in USD; other currencies wait for exchange rates. */
function structuredSalary(
  min: number | null | undefined,
  max: number | null | undefined,
  currency: string | null | undefined,
  period: string | null | undefined,
): Salary | undefined {
  if (!min && !max) return undefined;
  const per = period ?? "";
  if (/week|fortnight/i.test(per)) return undefined;
  const p: Salary["period"] = /hour/i.test(per)
    ? "hour"
    : /month/i.test(per)
      ? "month"
      : /day|daily/i.test(per)
        ? "day"
        : "year";
  const cur = (currency || "USD").toUpperCase();
  const usd = cur === "USD";
  return {
    ...(min ? { min } : {}),
    ...(max ? { max } : {}),
    currency: cur,
    period: p,
    ...(usd && min ? { annualUsdMin: Math.round(min * PER_YEAR[p]) } : {}),
    ...(usd && max ? { annualUsdMax: Math.round(max * PER_YEAR[p]) } : {}),
    source: "structured",
  };
}

const text = (html: string) => {
  const descriptionHtml = sanitizeHtml(decodeEntities(html));
  return { descriptionHtml, descriptionText: htmlToText(descriptionHtml) };
};

/* Himalayas: search by country (it includes worldwide roles open there), newest first, 20 a page.
   `pubDate` is when the job was last updated, not posted, so it only bounds the search; the post
   date comes from when we first saw the job (docs/JOB_SOURCES.md section 8). */
const himalayasJob = z.object({
  title: z.string(),
  companyName: z.string(),
  employmentType: z.string().nullish(),
  minSalary: z.number().nullish(),
  maxSalary: z.number().nullish(),
  salaryPeriod: z.string().nullish(),
  currency: z.string().nullish(),
  locationRestrictions: z.array(z.string()).nullish(),
  description: z.string().nullish(),
  pubDate: z.number(),
  expiryDate: z.number().nullish(),
  applicationLink: z.string(),
  guid: z.string(),
});
const HIMALAYAS_QUERIES = ["engineer", "developer"];
const HIMALAYAS_MAX_PAGES = 15;

export const himalayas: FeedAdapter = {
  id: "himalayas",
  tier: 2,
  label: "Himalayas",
  async fetch({ http, countries, now }) {
    const out = new Map<string, NormalizedJob>();
    const since = now.getTime() - FRESH_DAYS * DAY;
    for (const country of countries.length ? countries : [null]) {
      for (const q of HIMALAYAS_QUERIES) {
        for (let page = 1; page <= HIMALAYAS_MAX_PAGES; page++) {
          const params = new URLSearchParams({ q, sort: "recent", page: String(page) });
          if (country) params.set("country", country);
          else params.set("worldwide", "true");
          const res = await http.getJson<{ jobs?: unknown[] }>(`https://himalayas.app/jobs/api/search?${params}`);
          const jobs = (res.jobs ?? []).flatMap((j) => {
            const p = himalayasJob.safeParse(j);
            return p.success ? [p.data] : [];
          });
          if (!jobs.length) break;
          for (const j of jobs) {
            if (j.pubDate * 1000 < since) continue;
            if (j.expiryDate && j.expiryDate * 1000 < now.getTime()) continue; // their terms: remove expired jobs
            const restrictions = j.locationRestrictions ?? [];
            // An empty restriction list means anywhere (their docs); the country names go through the location rules.
            const { remoteScope } = restrictions.length
              ? locate([`Remote, ${restrictions.join(", ")}`], { workplace: "remote" })
              : { remoteScope: { kind: "worldwide" as const, confidence: "structured" as const } };
            out.set(j.guid, {
              source: "himalayas",
              tier: 2,
              sourceJobId: j.guid,
              companyName: j.companyName.trim(),
              title: j.title.trim(),
              ...text(j.description ?? ""),
              applyUrl: j.applicationLink,
              canonicalUrl: canonicalUrl(j.guid),
              locationRaw: restrictions.length ? `Remote (${restrictions.join(", ")})` : "Remote (anywhere)",
              workplace: "remote",
              remoteScope: { ...remoteScope, confidence: "structured" },
              employmentType: employmentType(j.employmentType),
              salary: structuredSalary(j.minSalary, j.maxSalary, j.currency, j.salaryPeriod),
              postedAt: undefined,
              postedAtSource: "unknown",
              attribution: { label: "Himalayas", url: j.guid },
              closesAt: j.expiryDate ? new Date(j.expiryDate * 1000) : undefined,
            });
          }
          // "Recent" is not strictly by date: stop only when a whole page is older than the window.
          if (jobs.every((j) => j.pubDate * 1000 < since)) break;
        }
      }
    }
    return [...out.values()];
  },
};

/* Remotive: every active job in one call (their API returns a small set, delayed 24 hours).
   `publication_date` is the post date on Remotive, written without a zone; it is UTC. */
const remotiveJob = z.object({
  id: z.number(),
  url: z.string(),
  title: z.string(),
  company_name: z.string(),
  job_type: z.string().nullish(),
  publication_date: z.string(),
  candidate_required_location: z.string().nullish(),
  salary: z.string().nullish(),
  description: z.string().nullish(),
});

export const remotive: FeedAdapter = {
  id: "remotive",
  tier: 2,
  label: "Remotive",
  async fetch({ http }) {
    const res = await http.getJson<{ jobs?: unknown[] }>("https://remotive.com/api/remote-jobs");
    return (res.jobs ?? []).flatMap((raw) => {
      const p = remotiveJob.safeParse(raw);
      if (!p.success) return [];
      const j = p.data;
      const where = j.candidate_required_location?.trim() || "";
      const posted = new Date(
        /[zZ]|[+-]\d\d:?\d\d$/.test(j.publication_date) ? j.publication_date : `${j.publication_date}Z`,
      );
      const { workplace, remoteScope } = locate([where ? `Remote, ${where}` : "Remote"], { workplace: "remote" });
      const body = text(j.description ?? "");
      return [
        {
          source: "remotive",
          tier: 2 as const,
          sourceJobId: String(j.id),
          companyName: j.company_name.trim(),
          title: j.title.trim(),
          ...body,
          applyUrl: j.url,
          canonicalUrl: canonicalUrl(j.url),
          locationRaw: where ? `Remote (${where})` : "Remote",
          workplace,
          remoteScope,
          employmentType: employmentType(j.job_type),
          salary: (j.salary ? parseSalaryText(j.salary) : undefined) ?? parseSalaryText(body.descriptionText),
          postedAt: Number.isNaN(posted.getTime()) ? undefined : posted,
          postedAtSource: Number.isNaN(posted.getTime()) ? ("unknown" as const) : ("source_field" as const),
          attribution: { label: "Remotive", url: j.url },
        },
      ];
    });
  },
};

/* Jobicy: the last 7 days only (their API's window), up to 100 a page with a cursor.
   `pubDate` is the original publication date. Apply goes to the Jobicy page (their free-API rule). */
const jobicyJob = z.object({
  id: z.number(),
  url: z.string(),
  jobTitle: z.string(),
  companyName: z.string(),
  jobType: z.array(z.string()).nullish(),
  jobGeo: z.string().nullish(),
  jobDescription: z.string().nullish(),
  pubDate: z.string(),
  salaryMin: z.number().nullish(),
  salaryMax: z.number().nullish(),
  salaryCurrency: z.string().nullish(),
  salaryPeriod: z.string().nullish(),
});
const JOBICY_INDUSTRIES = ["engineering", "admin"]; // Software Engineering; DevOps & Infrastructure
const JOBICY_MAX_PAGES = 5;

export const jobicy: FeedAdapter = {
  id: "jobicy",
  tier: 2,
  label: "Jobicy",
  async fetch({ http }) {
    const out = new Map<string, NormalizedJob>();
    for (const industry of JOBICY_INDUSTRIES) {
      let cursor: string | null = null;
      for (let page = 0; page < JOBICY_MAX_PAGES; page++) {
        const params = new URLSearchParams({ industry, count: "100" });
        if (cursor) params.set("cursor", cursor);
        const res = await http.getJson<{ jobs?: unknown[]; nextCursor?: string | null; hasMore?: boolean }>(
          `https://jobicy.com/api/jobs?${params}`,
        );
        for (const raw of res.jobs ?? []) {
          const p = jobicyJob.safeParse(raw);
          if (!p.success) continue;
          const j = p.data;
          const geo = (j.jobGeo ?? "").replace(/\s+/g, " ").trim();
          const { workplace, remoteScope } = locate([geo ? `Remote, ${geo}` : "Remote"], { workplace: "remote" });
          const posted = new Date(j.pubDate);
          out.set(String(j.id), {
            source: "jobicy",
            tier: 2,
            sourceJobId: String(j.id),
            companyName: decodeEntities(j.companyName).trim(),
            title: decodeEntities(j.jobTitle).trim(),
            ...text(j.jobDescription ?? ""),
            applyUrl: j.url,
            canonicalUrl: canonicalUrl(j.url),
            locationRaw: geo ? `Remote (${geo})` : "Remote",
            workplace,
            remoteScope,
            employmentType: employmentType(j.jobType?.[0]),
            salary: structuredSalary(j.salaryMin, j.salaryMax, j.salaryCurrency, j.salaryPeriod),
            postedAt: Number.isNaN(posted.getTime()) ? undefined : posted,
            postedAtSource: Number.isNaN(posted.getTime()) ? "unknown" : "source_field",
            attribution: { label: "Jobicy", url: j.url },
          });
        }
        cursor = res.hasMore && res.nextCursor ? res.nextCursor : null;
        if (!cursor) break;
      }
    }
    return [...out.values()];
  },
};

/* Remote OK: the latest 100 jobs in one array whose first element is their legal notice.
   Terms (in that notice): link back to the job's Remote OK page without nofollow and name
   Remote OK; do not use their logo. `date` is the post date; pay of 0 means not listed. */
const remoteokJob = z.object({
  id: z.union([z.string(), z.number()]),
  date: z.string(),
  company: z.string(),
  position: z.string(),
  location: z.string().nullish(),
  salary_min: z.union([z.number(), z.string()]).nullish(),
  salary_max: z.union([z.number(), z.string()]).nullish(),
  description: z.string().nullish(),
  url: z.string(),
  apply_url: z.string().nullish(),
});
const positive = (v: number | string | null | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export const remoteok: FeedAdapter = {
  id: "remoteok",
  tier: 2,
  label: "Remote OK",
  async fetch({ http, now }) {
    const res = await http.getJson<unknown[]>("https://remoteok.com/api");
    const out: NormalizedJob[] = [];
    for (const raw of Array.isArray(res) ? res.slice(1) : []) {
      const p = remoteokJob.safeParse(raw);
      if (!p.success) continue;
      const j = p.data;
      const posted = new Date(j.date);
      if (Number.isNaN(posted.getTime()) || now.getTime() - posted.getTime() > FRESH_DAYS * DAY) continue;
      const place = (j.location ?? "").trim();
      const { workplace, remoteScope } = locate([place ? `Remote, ${place}` : "Remote"], { workplace: "remote" });
      const url = j.url.replace(/^https:\/\/remoteOK\.com/i, "https://remoteok.com");
      out.push({
        source: "remoteok",
        tier: 2,
        sourceJobId: String(j.id),
        companyName: decodeEntities(j.company).trim(),
        title: decodeEntities(j.position).trim(),
        ...text(j.description ?? ""),
        applyUrl: url,
        canonicalUrl: canonicalUrl(url),
        locationRaw: place ? `Remote (${place})` : "Remote",
        workplace,
        remoteScope,
        salary: structuredSalary(positive(j.salary_min), positive(j.salary_max), "USD", "year"),
        postedAt: posted,
        postedAtSource: "source_field",
        attribution: { label: "Remote OK", url },
      });
    }
    return out;
  },
};

/* Arbeitnow: 300 jobs a page, newest first, mostly in Germany. Only `remote` jobs are kept.
   `created_at` is seconds since epoch. Terms (in `meta.terms`): free, do not abuse, link back. */
const arbeitnowJob = z.object({
  slug: z.string(),
  company_name: z.string(),
  title: z.string(),
  description: z.string().nullish(),
  remote: z.boolean(),
  url: z.string(),
  job_types: z.array(z.string()).nullish(),
  location: z.string().nullish(),
  created_at: z.number(),
});
const ARBEITNOW_MAX_PAGES = 3;

export const arbeitnow: FeedAdapter = {
  id: "arbeitnow",
  tier: 2,
  label: "Arbeitnow",
  async fetch({ http, now }) {
    const out: NormalizedJob[] = [];
    const cutoff = now.getTime() - FRESH_DAYS * DAY;
    for (let page = 1; page <= ARBEITNOW_MAX_PAGES; page++) {
      const res = await http.getJson<{ data?: unknown[]; links?: { next?: string | null } }>(
        `https://www.arbeitnow.com/api/job-board-api?page=${page}`,
      );
      let older = false;
      for (const raw of res.data ?? []) {
        const p = arbeitnowJob.safeParse(raw);
        if (!p.success) continue;
        const j = p.data;
        const posted = new Date(j.created_at * 1000);
        if (posted.getTime() < cutoff) {
          older = true;
          continue;
        }
        if (!j.remote) continue;
        const place = (j.location ?? "").trim();
        const remotePlace = !place ? "Remote" : /remote/i.test(place) ? place : `Remote, ${place}`;
        const { workplace, remoteScope } = locate([remotePlace], { workplace: "remote" });
        out.push({
          source: "arbeitnow",
          tier: 2,
          sourceJobId: j.slug,
          companyName: decodeEntities(j.company_name).trim(),
          title: decodeEntities(j.title).trim(),
          ...text(j.description ?? ""),
          applyUrl: j.url,
          canonicalUrl: canonicalUrl(j.url),
          locationRaw: remotePlace,
          workplace,
          remoteScope,
          employmentType: employmentType(j.job_types?.[0]),
          postedAt: posted,
          postedAtSource: "source_field",
          attribution: { label: "Arbeitnow", url: j.url },
        });
      }
      if (older || !res.links?.next) break;
    }
    return out;
  },
};

/* We Work Remotely: public RSS per category. Their RSS page: "Anyone can use the feed, all we
   ask is that you attribute the links back to We Work Remotely." Titles read "Company: Title";
   `region` says where the job is open; `expires_at` is when the listing ends. */
const WWR_FEEDS = [
  "remote-back-end-programming-jobs",
  "remote-full-stack-programming-jobs",
  "remote-front-end-programming-jobs",
  "remote-devops-sysadmin-jobs",
];

export function parseWwrRss(xml: string, now: Date): NormalizedJob[] {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const out: NormalizedJob[] = [];
  for (const item of [...doc.querySelectorAll("item")]) {
    const field = (name: string) => item.querySelector(name)?.textContent?.trim() ?? "";
    const guid = field("guid") || field("link").split("?")[0];
    const posted = new Date(field("pubDate"));
    if (!guid || Number.isNaN(posted.getTime()) || now.getTime() - posted.getTime() > FRESH_DAYS * DAY) continue;
    const full = decodeEntities(field("title"));
    const split = full.indexOf(": ");
    if (split < 1) continue;
    const region = field("region");
    const country = field("country");
    const where = [region, country].filter(Boolean).join(", ");
    const { workplace, remoteScope } = locate([where ? `Remote, ${where}` : "Remote"], { workplace: "remote" });
    const expires = new Date(field("expires_at"));
    out.push({
      source: "weworkremotely",
      tier: 2,
      sourceJobId: guid.replace(/^https:\/\/weworkremotely\.com\/remote-jobs\//, ""),
      companyName: full.slice(0, split).trim(),
      title: full.slice(split + 2).trim(),
      ...text(field("description")),
      applyUrl: guid,
      canonicalUrl: canonicalUrl(guid),
      locationRaw: where ? `Remote (${where})` : "Remote",
      workplace,
      remoteScope,
      employmentType: employmentType(field("type")),
      postedAt: posted,
      postedAtSource: "source_field",
      attribution: { label: "We Work Remotely", url: guid },
      ...(Number.isNaN(expires.getTime()) ? {} : { closesAt: expires }),
    });
  }
  return out;
}

export const weworkremotely: FeedAdapter = {
  id: "weworkremotely",
  tier: 2,
  label: "We Work Remotely",
  async fetch({ http, now }) {
    const out = new Map<string, NormalizedJob>();
    for (const feed of WWR_FEEDS) {
      const res = await http.get(`https://weworkremotely.com/categories/${feed}.rss`, {
        accept: "application/rss+xml",
      });
      for (const j of parseWwrRss(res.text, now)) out.set(j.sourceJobId, j);
    }
    return [...out.values()];
  },
};

/* Hacker News "Who is hiring?": the monthly thread through the Algolia HN Search API
   (public, no key). Companies write the posts themselves, first line by convention
   "Company | Role | Place | REMOTE | Pay | URL". Read by code, not a model: a thread has
   hundreds of posts and the daily run has no shared key (DECISIONS.md, 2026-12-05). */
const hnComment = z.object({
  id: z.number(),
  created_at: z.string(),
  text: z.string().nullish(),
});
const HN_ROLE =
  /\b(engineer|engineering|developer|scientist|designer|architect|analyst|manager|lead|sre|devops|founding|cto|head of|intern|researcher|programmer|roles?)\b/i;
const HN_ONSITE = /\b(onsite|on-site|in[- ]person|in office)\b/i;
const HN_CAREERS = /careers|jobs|apply|greenhouse|lever\.co|ashbyhq|workable|smartrecruiters|recruitee|workatastartup/i;

export type HnPost = {
  company: string;
  roles: string[];
  /** The parts of the first line that say the job is remote, as written. */
  remoteText: string[];
  employment?: string;
  urls: string[];
};

/** An attribute value as written in HN's HTML ("https:&#x2F;&#x2F;a.com&#x2F;?x=1&amp;y=2") to plain text. */
const attrText = (v: string) =>
  v
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

/** The first line of a top-level comment, split on "|". null when it is not a job post. */
export function parseHnPost(html: string): HnPost | null {
  const firstHtml = html.split(/<p>/i)[0];
  const first = htmlToText(sanitizeHtml(firstHtml)).replace(/\s+/g, " ").trim();
  const parts = first
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;
  // "Shepherd (Series B)", "Mastra YC'25", "Acme (YC W24)" to the name alone.
  const company = parts[0]
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/\s+\(?YC\s*'?[A-Z]?\d{2}\)?$/i, "")
    .trim();
  if (!company || company.length > 80) return null;
  const rest = parts.slice(1);
  const remoteText = rest.filter((p) => /\bremote\b/i.test(p) && !HN_ONSITE.test(p));
  const roles = rest.filter((p) => HN_ROLE.test(p) && !/\bremote\b/i.test(p) && !/^https?:/i.test(p));
  const employment = rest.find((p) => /full[- ]?time|part[- ]?time|contract|intern/i.test(p));
  const urls = [...html.matchAll(/href="([^"]+)"/gi)]
    .map((m) => attrText(m[1]))
    .filter((u) => /^https?:\/\//i.test(u) && !/news\.ycombinator\.com/i.test(u));
  return { company, roles, remoteText, employment, urls };
}

export const hackernews: FeedAdapter = {
  id: "hackernews",
  tier: 2,
  label: "Hacker News",
  async fetch({ http, now }) {
    const search = await http.getJson<{ hits?: { objectID: string; title?: string }[] }>(
      "https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=5",
    );
    const thread = (search.hits ?? []).find((h) => /^Ask HN: Who is hiring\?/i.test(h.title ?? ""));
    if (!thread) return [];
    const item = await http.getJson<{ children?: unknown[] }>(`https://hn.algolia.com/api/v1/items/${thread.objectID}`);
    const out: NormalizedJob[] = [];
    for (const raw of item.children ?? []) {
      const p = hnComment.safeParse(raw);
      if (!p.success || !p.data.text) continue;
      const c = p.data;
      const posted = new Date(c.created_at);
      if (Number.isNaN(posted.getTime()) || now.getTime() - posted.getTime() > FRESH_DAYS * DAY) continue;
      const post = parseHnPost(c.text!);
      if (!post || !post.remoteText.length) continue;
      const { workplace, remoteScope } = locate(post.remoteText, { workplace: "remote" });
      const link = `https://news.ycombinator.com/item?id=${c.id}`;
      const careers = post.urls.find((u) => HN_CAREERS.test(u)) ?? post.urls[0];
      const body = text(c.text!);
      out.push({
        source: "hackernews",
        tier: 2,
        sourceJobId: String(c.id),
        companyName: post.company,
        title: post.roles.length ? post.roles.join(", ").slice(0, 200) : "Multiple roles",
        ...body,
        applyUrl: careers ?? link,
        canonicalUrl: canonicalUrl(link),
        locationRaw: post.remoteText.join("; "),
        workplace,
        remoteScope,
        employmentType: employmentType(post.employment),
        salary: parseSalaryText(body.descriptionText.split("\n")[0]),
        postedAt: posted,
        postedAtSource: "source_field",
        attribution: { label: "Hacker News", url: link },
      });
    }
    return out;
  },
};

/* JSearch (tier 3, docs/JOB_SOURCES.md section 5): Google for Jobs through RapidAPI, 200 requests a month
   on the free plan, so at most 5 a run. `/search` was retired; `/search-v2` (checked 2026-12-05) answers 10
   jobs a request with no post date, pay or country fields, and `job_is_remote` false even on remote jobs.
   `date_posted=week` keeps it to the last 7 days; `country` is where the person lives, which turns up jobs
   open to Asia that the default (us) never shows. The post date is when we first saw the job. */
const jsearchJob = z.object({
  job_id: z.string(),
  job_uid: z.string().nullish(),
  job_title: z.string(),
  employer_name: z.string(),
  job_publisher: z.string().nullish(),
  job_employment_type: z.string().nullish(),
  job_apply_link: z.string(),
  apply_options: z
    .array(z.object({ apply_link: z.string(), publisher: z.string().nullish(), is_direct: z.boolean().nullish() }))
    .nullish(),
  job_description: z.string().nullish(),
  job_location: z.string().nullish(),
  job_posted_at_datetime_utc: z.string().nullish(),
  job_salary_string: z.string().nullish(),
});
export const JSEARCH_CALLS_PER_RUN = 5;

/** The searches for today: every (title, country) pair in turn, a different slice each day when there are more than fit. */
export function jsearchQueries(searches: FeedSearch[], now: Date, budget = JSEARCH_CALLS_PER_RUN): FeedSearch[] {
  const seen = new Set<string>();
  const all = searches.filter((q) => {
    const key = `${q.title.toLowerCase().trim()}|${q.country?.toLowerCase() ?? ""}`;
    if (!q.title.trim() || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (all.length <= budget) return all;
  const start = (Math.floor(now.getTime() / DAY) * budget) % all.length;
  return Array.from({ length: budget }, (_, i) => all[(start + i) % all.length]);
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** JSearch descriptions are plain text with line breaks. */
const plainToHtml = (t: string) =>
  t
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, "<br>")}</p>`)
    .join("");

export const jsearch: FeedAdapter = {
  id: "jsearch",
  tier: 3,
  label: "Google for Jobs (JSearch)",
  enabled: (ctx) => !!ctx.keys?.jsearch?.apiKey && !!ctx.keys.jsearch.host,
  async fetch(ctx) {
    const key = ctx.keys?.jsearch;
    if (!key) return [];
    const out: NormalizedJob[] = [];
    const seen = new Set<string>();
    for (const q of jsearchQueries(ctx.searches ?? [], ctx.now)) {
      const url = new URL(`https://${key.host}/search-v2`);
      url.searchParams.set("query", `${q.title} remote`);
      url.searchParams.set("date_posted", "week");
      url.searchParams.set("work_from_home", "true");
      if (q.country) url.searchParams.set("country", q.country.toLowerCase());
      const res = await ctx.http.getJson<{ data?: { jobs?: unknown[] } }>(url.toString(), {
        "x-rapidapi-key": key.apiKey,
        "x-rapidapi-host": key.host,
      });
      for (const raw of res?.data?.jobs ?? []) {
        const p = jsearchJob.safeParse(raw);
        if (!p.success) continue;
        const j = p.data;
        const id = j.job_uid || j.job_id;
        if (seen.has(id)) continue;
        seen.add(id);
        // The company's own board when one of the apply options is on it, so apply-link resolution finds the board.
        const options = j.apply_options ?? [];
        const apply =
          options.find((o) => detectAtsFromUrl(o.apply_link))?.apply_link ??
          options.find((o) => o.is_direct)?.apply_link ??
          j.job_apply_link;
        // "Bangladesh (+128 others)" names one country of many: the scope is left to the description.
        const place = (j.job_location ?? "").trim();
        const many = /\(\+\d+ others?\)/i.test(place);
        // "Anywhere" is Google's word for anywhere in the searched country, usually the US: unknown, not worldwide.
        const anywhere = /^anywhere$/i.test(place);
        const named = place && !many && !anywhere ? place : "";
        // A title such as "Engineer - Mobile iOS (Remote Eligible in Bulgaria)" names the scope itself.
        const inTitle = remotePhraseInTitle(j.job_title);
        const { workplace, remoteScope } = locate([inTitle ?? (named ? `Remote, ${named}` : "Remote")], {
          workplace: "remote",
        });
        const posted = j.job_posted_at_datetime_utc ? new Date(j.job_posted_at_datetime_utc) : undefined;
        const descriptionHtml = sanitizeHtml(plainToHtml(j.job_description ?? ""));
        out.push({
          source: "jsearch",
          tier: 3,
          sourceJobId: id,
          companyName: j.employer_name.trim(),
          title: j.job_title.trim(),
          descriptionHtml,
          descriptionText: htmlToText(descriptionHtml),
          applyUrl: apply,
          canonicalUrl: canonicalUrl(apply),
          locationRaw: inTitle
            ? inTitle
            : place && !anywhere
              ? `Remote (${place.replace(/\s+/g, " ").replace(/\s*\(\+(\d+) others?\)/i, " and $1 other places")})`
              : "Remote",
          workplace,
          remoteScope,
          employmentType: employmentType(j.job_employment_type),
          salary: j.job_salary_string ? parseSalaryText(j.job_salary_string) : undefined,
          postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : undefined,
          postedAtSource: "source_field",
          attribution: { label: j.job_publisher ? `${j.job_publisher} via JSearch` : "JSearch", url: j.job_apply_link },
        });
      }
    }
    return out;
  },
};

export const FEEDS: Record<FeedId, FeedAdapter> = {
  himalayas,
  remotive,
  jobicy,
  remoteok,
  arbeitnow,
  weworkremotely,
  hackernews,
  jsearch,
};
