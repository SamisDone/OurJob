import { z } from "zod";
import type { EmploymentType, Salary, Workplace } from "@/lib/jobs/types";
import { PER_YEAR } from "@/lib/pipeline/salary";
import { careersJsonld } from "./careers-jsonld";
import type { AtsType, BoardAdapter, Posting } from "./types";

/**
 * Tier 1 adapters, coded against real responses saved in
 * tests/fixtures/sources/{greenhouse,lever,ashby}/ (DECISIONS.md, 2026-11-02).
 * Each posting is read on its own, so one odd posting never loses the board.
 */

const date = (v: string | number | null | undefined) => {
  if (v === null || v === undefined || v === "") return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
};
const each = <T>(items: unknown, schema: z.ZodType<T>, map: (item: T) => Posting | null): Posting[] =>
  (Array.isArray(items) ? items : []).flatMap((item) => {
    const parsed = schema.safeParse(item);
    const out = parsed.success ? map(parsed.data) : null;
    return out ? [out] : [];
  });

/* Greenhouse: `first_published` is the post date; `updated_at` changes on every edit, so it is never used. */
const greenhouseJob = z.object({
  id: z.number(),
  title: z.string(),
  absolute_url: z.string(),
  location: z.object({ name: z.string() }).nullish(),
  first_published: z.string().nullish(),
  content: z.string().nullish(),
});

export const greenhouse: BoardAdapter = {
  id: "greenhouse",
  tier: 1,
  label: "Careers page (Greenhouse)",
  url: (slug) => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`,
  parse: (json) =>
    each((json as { jobs?: unknown })?.jobs, greenhouseJob, (j) => ({
      sourceJobId: String(j.id),
      title: j.title.trim(),
      html: j.content ?? "",
      url: j.absolute_url,
      applyUrl: j.absolute_url,
      locations: splitLocations(j.location?.name ?? ""),
      hints: {},
      postedAt: date(j.first_published),
    })),
};

/* Lever: `createdAt` is ms since epoch; `workplaceType` and `country` are structured. */
const leverJob = z.object({
  id: z.string(),
  text: z.string(),
  hostedUrl: z.string(),
  applyUrl: z.string().nullish(),
  createdAt: z.number().nullish(),
  description: z.string().nullish(),
  lists: z.array(z.object({ text: z.string(), content: z.string() })).nullish(),
  additional: z.string().nullish(),
  categories: z
    .object({
      location: z.string().nullish(),
      allLocations: z.array(z.string()).nullish(),
      commitment: z.string().nullish(),
    })
    .nullish(),
  workplaceType: z.string().nullish(),
  country: z.string().nullish(),
});

const LEVER_WORKPLACE: Record<string, Workplace> = { remote: "remote", hybrid: "hybrid", onsite: "onsite" };

export const lever: BoardAdapter = {
  id: "lever",
  tier: 1,
  label: "Careers page (Lever)",
  url: (slug) => `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
  parse: (json) =>
    each(json, leverJob, (j) => {
      const lists = (j.lists ?? []).map((l) => `<h3>${l.text}</h3><ul>${l.content}</ul>`).join("");
      const locations = j.categories?.allLocations?.length
        ? j.categories.allLocations
        : splitLocations(j.categories?.location ?? "");
      return {
        sourceJobId: j.id,
        title: j.text.trim(),
        html: `${j.description ?? ""}${lists}${j.additional ?? ""}`,
        url: j.hostedUrl,
        applyUrl: j.applyUrl || j.hostedUrl,
        locations,
        hints: {
          workplace: LEVER_WORKPLACE[j.workplaceType ?? ""],
          countries: j.country && /^[A-Z]{2}$/.test(j.country) ? [j.country] : undefined,
        },
        employmentType: employmentType(j.categories?.commitment),
        postedAt: date(j.createdAt),
      };
    }),
};

/* Ashby: `publishedAt`, `isRemote`, `workplaceType`, and an address per location. Unlisted postings are skipped. */
const ashbyAddress = z
  .object({ postalAddress: z.object({ addressCountry: z.string().nullish() }).nullish() })
  .nullish();
const ashbyJob = z.object({
  id: z.string(),
  title: z.string(),
  location: z.string().nullish(),
  secondaryLocations: z.array(z.object({ location: z.string().nullish(), address: ashbyAddress })).nullish(),
  address: ashbyAddress,
  publishedAt: z.string().nullish(),
  isListed: z.boolean().nullish(),
  isRemote: z.boolean().nullish(),
  workplaceType: z.string().nullish(),
  employmentType: z.string().nullish(),
  jobUrl: z.string(),
  applyUrl: z.string().nullish(),
  descriptionHtml: z.string().nullish(),
});

const ASHBY_WORKPLACE: Record<string, Workplace> = { Remote: "remote", Hybrid: "hybrid", OnSite: "onsite" };

export const ashby: BoardAdapter = {
  id: "ashby",
  tier: 1,
  label: "Careers page (Ashby)",
  url: (slug) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
  parse: (json) =>
    each((json as { jobs?: unknown })?.jobs, ashbyJob, (j) => {
      if (j.isListed === false) return null;
      const all = [{ location: j.location, address: j.address }, ...(j.secondaryLocations ?? [])];
      return {
        sourceJobId: j.id,
        title: j.title.trim(),
        html: j.descriptionHtml ?? "",
        url: j.jobUrl,
        applyUrl: j.applyUrl || j.jobUrl,
        locations: all.map((l) => l.location?.trim() ?? "").filter(Boolean),
        hints: {
          workplace: ASHBY_WORKPLACE[j.workplaceType ?? ""] ?? (j.isRemote ? "remote" : undefined),
          // Country names ("United States", "European Union"); the location rules read them like a location.
          countries: all.map((l) => l.address?.postalAddress?.addressCountry?.trim() ?? "").filter(Boolean),
        },
        employmentType: employmentType(j.employmentType),
        postedAt: date(j.publishedAt),
      };
    }),
};

/**
 * "Machine Learning Engineer - EMEA Remote" to "EMEA Remote": the part of a
 * title that says where a remote job is open, when the board's own location is
 * only the office it belongs to.
 */
export function remotePhraseInTitle(title: string): string | undefined {
  const bracketed = [...title.matchAll(/[([]([^)\]]+)[)\]]/g)].map((m) => m[1].trim());
  const rest = title
    .replace(/[([][^)\]]*[)\]]/g, " ")
    .split(/\s+[-–|]\s+/)
    .slice(1)
    .map((p) => p.trim());
  return [...bracketed, ...rest].find((p) => /\bremote\b/i.test(p));
}

/* Workable: the widget API with `details=true` carries the description. `published_on` is a date
   only; `telecommuting` marks remote jobs, whose `locations` name the office they belong to. */
const workableJob = z.object({
  title: z.string(),
  shortcode: z.string(),
  url: z.string(),
  application_url: z.string().nullish(),
  published_on: z.string().nullish(),
  telecommuting: z.boolean().nullish(),
  employment_type: z.string().nullish(),
  description: z.string().nullish(),
  requirements: z.string().nullish(),
  benefits: z.string().nullish(),
  locations: z
    .array(
      z.object({
        country: z.string().nullish(),
        countryCode: z.string().nullish(),
        city: z.string().nullish(),
        region: z.string().nullish(),
      }),
    )
    .nullish(),
});

export const workable: BoardAdapter = {
  id: "workable",
  tier: 1,
  label: "Careers page (Workable)",
  url: (slug) => `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}?details=true`,
  parse: (json) =>
    each((json as { jobs?: unknown })?.jobs, workableJob, (j) => {
      const offices = (j.locations ?? [])
        .map((l) => [l.city, l.region, l.country].filter(Boolean).join(", "))
        .filter(Boolean);
      return {
        sourceJobId: j.shortcode,
        title: j.title.trim(),
        html: [j.description, j.requirements, j.benefits].filter(Boolean).join(""),
        url: j.url,
        applyUrl: j.application_url || j.url,
        // A remote job's office says nothing about where he may work from; the title often does.
        locations: j.telecommuting ? [remotePhraseInTitle(j.title) ?? "Remote"] : offices,
        hints: {
          workplace: j.telecommuting ? "remote" : undefined,
          countries: j.telecommuting
            ? undefined
            : (j.locations ?? []).map((l) => l.countryCode ?? "").filter((c) => /^[A-Z]{2}$/.test(c)),
        },
        employmentType: employmentType(j.employment_type),
        postedAt: date(j.published_on ? `${j.published_on}T00:00:00Z` : undefined),
      };
    }),
};

/* SmartRecruiters: the list has no descriptions, so each fresh posting is fetched on its own.
   `releasedDate` is the post date; `location.remote` and `hybrid` are structured. */
const srLocation = z
  .object({
    fullLocation: z.string().nullish(),
    country: z.string().nullish(),
    remote: z.boolean().nullish(),
    hybrid: z.boolean().nullish(),
  })
  .nullish();
const srPosting = z.object({
  id: z.string(),
  name: z.string(),
  releasedDate: z.string().nullish(),
  location: srLocation,
  typeOfEmployment: z.object({ label: z.string().nullish() }).nullish(),
  company: z.object({ identifier: z.string().nullish() }).nullish(),
});
const srDetail = srPosting.extend({
  postingUrl: z.string().nullish(),
  applyUrl: z.string().nullish(),
  jobAd: z
    .object({
      sections: z.record(z.string(), z.object({ title: z.string().nullish(), text: z.string().nullish() }).nullish()),
    })
    .nullish(),
});

const SR_PAGE = 100;
const SR_MAX_PAGES = 5;
/** Descriptions fetched per company and run: one request each, so a big employer cannot take the run. */
const SR_MAX_DETAILS = 30;
/** The sections that describe the job; "companyDescription" is the same boilerplate on every post. */
const SR_SECTIONS = ["jobDescription", "qualifications", "additionalInformation"];

const srPostingOf = (slug: string, j: z.infer<typeof srPosting>, detail?: z.infer<typeof srDetail>): Posting => {
  const loc = j.location;
  const country = loc?.country?.toUpperCase();
  const sections = detail?.jobAd?.sections ?? {};
  const url = detail?.postingUrl || `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}/${j.id}`;
  return {
    sourceJobId: j.id,
    title: j.name.trim(),
    html: SR_SECTIONS.map((k) => sections[k])
      .filter((s) => s?.text)
      .map((s) => `${s!.title ? `<h3>${s!.title}</h3>` : ""}${s!.text}`)
      .join(""),
    url,
    applyUrl: detail?.applyUrl || url,
    locations: loc?.fullLocation ? [loc.fullLocation] : [],
    hints: {
      workplace: loc?.remote ? "remote" : loc?.hybrid ? "hybrid" : loc ? "onsite" : undefined,
      countries: country && /^[A-Z]{2}$/.test(country) ? [country] : undefined,
    },
    employmentType: employmentType(j.typeOfEmployment?.label),
    postedAt: date(j.releasedDate),
  };
};

export const smartrecruiters: BoardAdapter = {
  id: "smartrecruiters",
  tier: 1,
  label: "Careers page (SmartRecruiters)",
  url: (slug) => `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=${SR_PAGE}`,
  /** One page of the list, without descriptions. */
  parse: (json) =>
    each((json as { content?: unknown })?.content, srPosting, (j) => srPostingOf(j.company?.identifier ?? "", j)),
  async fetchPostings(http, slug, now) {
    const list: z.infer<typeof srPosting>[] = [];
    for (let page = 0; page < SR_MAX_PAGES; page++) {
      const json = await http.getJson<{ content?: unknown; totalFound?: number }>(
        `${this.url(slug)}&offset=${page * SR_PAGE}`,
      );
      const items = Array.isArray(json?.content) ? json.content : [];
      for (const item of items) {
        const parsed = srPosting.safeParse(item);
        if (parsed.success) list.push(parsed.data);
      }
      if (items.length < SR_PAGE || (json.totalFound ?? 0) <= (page + 1) * SR_PAGE) break;
    }
    // Only a fresh job that is not office-only can reach the feed, so only those cost a request.
    const cutoff = now.getTime() - 8 * 86_400_000;
    let details = 0;
    const out: Posting[] = [];
    for (const j of list) {
      const released = date(j.releasedDate);
      const wanted = released && released.getTime() >= cutoff && (j.location?.remote || j.location?.hybrid);
      let detail: z.infer<typeof srDetail> | undefined;
      if (wanted && details < SR_MAX_DETAILS) {
        details++;
        const parsed = srDetail.safeParse(
          await http
            .getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings/${j.id}`)
            .catch(() => null),
        );
        if (parsed.success) detail = parsed.data;
      }
      out.push(srPostingOf(slug, j, detail));
    }
    return out;
  },
};

/* Recruitee: every published offer with its description and requirements. `published_at` reads
   "2026-12-03 13:26:40 UTC"; `remote`, `hybrid` and `on_site` are structured, pay is structured. */
const recruiteeOffer = z.object({
  id: z.number(),
  title: z.string(),
  status: z.string().nullish(),
  careers_url: z.string(),
  careers_apply_url: z.string().nullish(),
  description: z.string().nullish(),
  requirements: z.string().nullish(),
  location: z.string().nullish(),
  country_code: z.string().nullish(),
  remote: z.boolean().nullish(),
  hybrid: z.boolean().nullish(),
  on_site: z.boolean().nullish(),
  published_at: z.string().nullish(),
  employment_type_code: z.string().nullish(),
  salary: z
    .object({
      min: z.union([z.number(), z.string()]).nullish(),
      max: z.union([z.number(), z.string()]).nullish(),
      period: z.string().nullish(),
      currency: z.string().nullish(),
    })
    .nullish(),
});

const amount = (v: number | string | null | undefined) => {
  const n = typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : v;
  return n && Number.isFinite(n) && n > 0 ? n : undefined;
};
const RECRUITEE_PERIOD: Record<string, Salary["period"]> = {
  year: "year",
  yearly: "year",
  annual: "year",
  month: "month",
  monthly: "month",
  day: "day",
  daily: "day",
  hour: "hour",
  hourly: "hour",
};

export function recruiteeSalary(s: z.infer<typeof recruiteeOffer>["salary"]): Salary | undefined {
  const min = amount(s?.min);
  const max = amount(s?.max);
  const period = RECRUITEE_PERIOD[(s?.period ?? "").toLowerCase()];
  const currency = s?.currency?.toUpperCase();
  if ((!min && !max) || !period || !currency || !/^[A-Z]{3}$/.test(currency)) return undefined;
  const usd = currency === "USD";
  return {
    ...(min ? { min } : {}),
    ...(max ? { max } : {}),
    currency,
    period,
    ...(usd && min ? { annualUsdMin: Math.round(min * PER_YEAR[period]) } : {}),
    ...(usd && max ? { annualUsdMax: Math.round(max * PER_YEAR[period]) } : {}),
    source: "structured",
  };
}

export const recruitee: BoardAdapter = {
  id: "recruitee",
  tier: 1,
  label: "Careers page (Recruitee)",
  url: (slug) => `https://${encodeURIComponent(slug)}.recruitee.com/api/offers/`,
  parse: (json) =>
    each((json as { offers?: unknown })?.offers, recruiteeOffer, (j) => {
      if (j.status && j.status !== "published") return null;
      const place = j.location?.trim() ?? "";
      return {
        sourceJobId: String(j.id),
        title: j.title.trim(),
        html: [j.description, j.requirements].filter(Boolean).join(""),
        url: j.careers_url,
        applyUrl: j.careers_apply_url || j.careers_url,
        // "Remote job" names no place; the country code then decides.
        locations: place ? [j.remote && !/remote/i.test(place) ? `Remote, ${place}` : place] : [],
        hints: {
          workplace: j.remote ? "remote" : j.hybrid ? "hybrid" : j.on_site ? "onsite" : undefined,
          countries: j.country_code && /^[A-Z]{2}$/.test(j.country_code) ? [j.country_code] : undefined,
        },
        employmentType: employmentType(j.employment_type_code?.split("_")[0]),
        postedAt: date(j.published_at?.replace(" UTC", "Z").replace(" ", "T")),
        salary: recruiteeSalary(j.salary),
      };
    }),
};

export const ADAPTERS: Record<AtsType, BoardAdapter> = {
  greenhouse,
  lever,
  ashby,
  workable,
  smartrecruiters,
  recruitee,
  "careers-jsonld": careersJsonld,
};

/** "Remote, Canada; Remote, United States" to its two locations; "Remote (United States | Canada)" stays one. */
export function splitLocations(raw: string): string[] {
  return raw
    .split(/\s*[;|]\s*(?![^()]*\))/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** "FullTime", "Full-time", "Permanent", "Contract", "Intern"... */
export function employmentType(raw: string | null | undefined): EmploymentType | undefined {
  const s = (raw ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (!s) return undefined;
  if (/intern/.test(s)) return "internship";
  if (/parttime/.test(s)) return "part_time";
  if (/contract|freelance|consult/.test(s)) return "contract";
  if (/temp/.test(s)) return "temporary";
  if (/fulltime|permanent|regular/.test(s)) return "full_time";
  return undefined;
}
