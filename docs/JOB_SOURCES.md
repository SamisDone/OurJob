# Job sources

This doc defines where jobs come from, how companies are discovered, and how jobs are normalized, deduplicated, dated and filtered.

**Status of the facts below:** endpoints and terms were collected from public docs and third-party write-ups in October 2026. Field names marked "(verify)" are expected, not confirmed. Before writing any adapter, read the current official docs, make one real request, save the response to `tests/fixtures/sources/<source>/`, and code against the fixture.

## 1. Source tiers

| Tier | What | Trust | Shown as |
|---|---|---|---|
| 1. Company direct | The company's own ATS job board API, or JobPosting structured data on the company's own careers site | Highest. The posting is the original. | "Direct from {Company}'s careers page ({ATS})" |
| 2. Job boards | Remote job boards and community hiring posts with official APIs or feeds | Medium. Usually a copy or a company-written post. | "Found on {Board}" plus the board's required attribution link |
| 3. Aggregators | Paid-tier APIs with free quotas that index many sites | Lowest. Often copies of copies. Optional, enabled only when a key is set. | "Found via {Aggregator}" |

**Preference rule:** when one real-world job is found in several tiers, keep one record, show the highest-tier version, and remember the other sources for dedupe. When a tier 2 or 3 job's apply link points to a supported ATS (section 3), fetch that ATS board, store the direct posting, and add the company to tracking. This is also the main discovery engine for lesser-known companies.

Each adapter implements one interface:

```ts
interface SourceAdapter {
  id: string;                         // "greenhouse", "remotive", ...
  tier: 1 | 2 | 3;
  enabled(env): boolean;              // false if a needed key is missing
  fetch(ctx: FetchContext): AsyncIterable<RawJob>;   // respects rate limits
  normalize(raw: RawJob): NormalizedJob | null;      // null = skip
}
```

## 2. Tier 1: company ATS boards (no key needed)

All are public, read-only endpoints that companies use to embed their own job listings. One request per company per run. They do not offer global search, so we need a list of companies (section 5).

| ATS | Endpoint (list jobs) | Notes |
|---|---|---|
| Greenhouse | `GET https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true` | Greenhouse's docs say Job Board GET endpoints need no auth. `content=true` includes the HTML description. Date fields: `updated_at` is always present; `first_published` is the post date (verified 2026-11-02; `content` arrives entity-encoded). `updated_at` is NOT a post date. A missing board answers 404 `{"status":404,"error":"Job not found"}`. |
| Lever | `GET https://api.lever.co/v0/postings/{site}?mode=json` | Published postings are public. EU-hosted boards use `api.eu.lever.co` (verify). Date: `createdAt` in ms epoch (verified 2026-11-02, with `workplaceType` remote/hybrid/onsite and `country` as an ISO code; no salary field seen, pay ranges sit in `additional`). A missing board answers 404 `{"ok":false,"error":"Document not found"}`. Some write-ups mention a 1 request/second crawl delay; respect it. |
| Ashby | `GET https://api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true` | Compensation summaries when the company publishes them. Date: `publishedAt` (verified 2026-11-02; evergreen postings keep their original date). `isListed`, `isRemote`, `workplaceType` (Remote, Hybrid), `location`, `secondaryLocations` and `address.postalAddress.addressCountry` (a country or region name) are present. |
| Workable | `GET https://apply.workable.com/api/v1/widget/accounts/{account}?details=true` | Widget endpoint; `details=true` adds `description` (and `requirements`, `benefits` when set). Verified 2026-12-05: `published_on` is a date only (the post date), `telecommuting` marks remote jobs, `locations` (with `countryCode`) name the office a remote job belongs to, so a remote job's scope is read from its title ("EMEA Remote") or left unknown. A board with no jobs answers `jobs: []`; an unknown account answers 404 with the text "Not Found". Paced at 1 request per 3 seconds. |
| SmartRecruiters | `GET https://api.smartrecruiters.com/v1/companies/{company}/postings?limit=100&offset=` | Verified 2026-12-05. Paginated (`totalFound`, `content`); the list has no description, so `GET .../postings/{id}` is fetched for each fresh posting that is remote or hybrid (at most 30 a company per run). `releasedDate` is the post date; `location.remote`, `hybrid` and `country` (lowercase ISO) are structured; the detail has `jobAd.sections` (the `companyDescription` section is boilerplate and left out), `postingUrl` and `applyUrl`. An unknown company answers 200 with `totalFound: 0`. The company id is case-sensitive in practice ("SmartRecruiters"). |
| Recruitee | `GET https://{company}.recruitee.com/api/offers/` | Verified 2026-12-05. `published_at` ("2026-12-03 13:26:40 UTC") is the post date; `remote`, `hybrid`, `on_site`, `country_code`, structured `salary` (`min`, `max`, `period`, `currency`, often all null), `description` and `requirements` (HTML), `careers_url` and `careers_apply_url` (often on the company's own domain). An unknown company answers 404 `{"error":"Not Found"}`. |

Later (Phase 4+, only after Phase 3 works): Personio, Breezy HR (`https://{company}.breezy.hr/json`), HireHive, Manatal. Workday has no documented public posting API; skip it unless Sam approves a plan.

**Careers sites without a known ATS:** many company careers pages embed schema.org `JobPosting` JSON-LD for search engines. Adapter `careers-jsonld` fetches the company's careers URL (and job detail pages linked from it, max 50 per company), parses `<script type="application/ld+json">`, and keeps `@type: JobPosting` entries. Use `datePosted`, `jobLocationType: TELECOMMUTE`, `applicantLocationRequirements`, `baseSalary`. Respect `robots.txt` for this adapter.

Built (2026-12-05) as `src/lib/sources/careers-jsonld.ts`, a seventh board type (`ats_type` `careers-jsonld`, `ats_slug` the careers page URL), coded against real pages in `tests/fixtures/sources/careers-jsonld/` (trimmed to their JSON-LD and links). It reads the page's own postings, then the job pages it links to on the same host (a path segment such as `jobs`, `careers`, `positions` followed by more) and the pages its postings name on the company's own domain (`careers.acme.com`), at most 50, one request per second per host, through the SSRF guard. Three failed pages in a row end that company's read for the run; a careers page that cannot be read counts as a failed crawl. A job page's posting replaces the listing's summary of the same job. Postings whose `hiringOrganization` is neither named like the company nor on its domain are skipped (a careers page can carry a partner's job board). `validThrough` in the past drops a posting and is stored as the close date; a `datePosted` more than a day ahead is ignored. For a TELECOMMUTE job, `applicantLocationRequirements` is the location ("Remote, United States"); without it, the office address is shown and the remote scope stays unknown. The job id is the posting's URL, so the listing's and the job page's versions are one job. The job card says "Careers page".

## 3. ATS detection (company website or careers URL to a board)

Given a URL, detect the ATS and slug:

1. Pattern match the URL itself:
   - `boards.greenhouse.io/{token}`, `job-boards.greenhouse.io/{token}` (and `.eu.` hosts) to Greenhouse
   - `jobs.lever.co/{site}`, `jobs.eu.lever.co/{site}` to Lever
   - `jobs.ashbyhq.com/{name}` to Ashby
   - `apply.workable.com/{account}` to Workable
   - `careers.smartrecruiters.com/{company}`, `jobs.smartrecruiters.com/{company}` to SmartRecruiters
   - `{company}.recruitee.com` to Recruitee
2. Otherwise fetch the page (and `/careers`, `/jobs` on the company domain) and search the HTML for those patterns, for Greenhouse embed scripts (`boards.greenhouse.io/embed/job_board?for={token}`), and for JobPosting JSON-LD.
3. Optionally probe slugs derived from the domain (`acme.com` to `acme`) against the ATS APIs, max 6 probes per company, 1 request/second. A 200 with jobs is a candidate.
4. Confirm the match: the board's company name or links should match the website domain. Unconfirmed matches are stored with `verified = false` and shown in the Companies screen for one-click confirmation.

Built (2026-12-05): step 1 as `detectAtsFromUrl` (`src/lib/sources/detect.ts`). The daily run applies it to every job-board and Hacker News apply link (`src/lib/pipeline/discover.ts`) and adds up to `PIPELINE_NEW_COMPANIES_PER_RUN` (50) new boards a run, unconfirmed; the next run fetches them. Steps 2 to 4 as `detectBoardForSite` (`src/lib/companies/site-detect.ts`): the careers URL, the home page, `/careers` and `/jobs` (robots.txt honored, through the SSRF guard), then up to 6 probes (Greenhouse, Lever and Ashby, with a slug from the domain when it resembles the name and from the name). A board the company's own page names under the company's name is confirmed; a probed board when a posting links to or mentions the company's domain. Step 5 (added with the `careers-jsonld` adapter): when no board is confirmed, a page from step 2 that publishes the company's JobPosting JSON-LD, itself or on one of the first two job pages it links to, becomes the company's `careers-jsonld` board, confirmed. It wins over a probed board that is not confirmed.

## 4. Tier 2: job boards and community posts

Use only official APIs or feeds. Store the attribution fields each one requires and show them on the card.

| Source | Endpoint | Terms to follow (verify on their site) |
|---|---|---|
| Remotive | `GET https://remotive.com/api/remote-jobs` (`category`, `company_name`, `search`, `limit`) | Verified 2026-11-03: returns every active job in one call (12 that day, all categories); `publication_date` is UTC without a zone; `salary` is free text. Terms (in every response): link back to the Remotive URL and name Remotive; listings delayed 24 hours; at most 4 calls a day, more than 2 a minute is blocked; never submit their jobs to other sites (Jooble, Google Jobs, LinkedIn Jobs); never show them to collect signups. |
| Himalayas | `GET https://himalayas.app/jobs/api/search?q=&country=&sort=recent&page=` (20 a page) | Verified 2026-11-03. `country` returns jobs open in that country, worldwide ones included. `pubDate` is when the job was last updated, NOT posted, so post dates come from first seen. `locationRestrictions` (country names, empty means anywhere), `timezoneRestrictions`, structured salary, `expiryDate`. Terms (himalayas.app/api): Apply uses `applicationLink` unchanged; show a visible link to the job on Himalayas; show jobs only in apps you run, never pass them to other boards, Google Jobs or LinkedIn (no JobPosting markup); remove jobs once they expire. No key: one shared public allowance (a free key gives 60 a minute, 10,000 a day). |
| Remote OK | `GET https://remoteok.com/api` | Verified 2026-12-05: a JSON array whose first element is the legal notice, then the latest 100 jobs (all categories). `date` is the post date (ISO), `location` free text ("US Only", often empty), `salary_min`/`salary_max` yearly USD with 0 for not listed, `url` and `apply_url` both on Remote OK. Terms (the notice): link back to the job's Remote OK URL with a followed link (no nofollow) and name Remote OK as the source; do not use their logo. |
| Jobicy | `GET https://jobicy.com/api/jobs?industry=&geo=&count=100&cursor=` | Verified 2026-11-03. Returns only the last 7 days; `pubDate` is the original publication date; `jobGeo` is a place list; structured salary. Terms (jobicy.com/jobs-rss-feed): credit Jobicy with a clickable source link; Apply goes to the Jobicy job page (free API); a new automated pass at most once an hour; storing and caching are allowed. |
| Arbeitnow | `GET https://www.arbeitnow.com/api/job-board-api?page=` | Verified 2026-12-05: 300 jobs a page, newest first, mostly onsite in Germany (23 of 300 remote that day); `remote` boolean, `created_at` seconds since epoch, `location`, `job_types`, `url` on Arbeitnow; company names as typed ("gitlab"). Terms (`meta.terms`): free public API, do not abuse, a link back is appreciated, commercial use by arrangement (OurJob is free and non-commercial). Only remote jobs are kept, at most 3 pages a run. |
| We Work Remotely | `GET https://weworkremotely.com/categories/{category}.rss` for back-end, full-stack, front-end and devops | Verified 2026-12-05. Their RSS page: "Anyone can use the feed, all we ask is that you attribute the links back to We Work Remotely." (Their separate keyed API has stricter terms, including no storing; we do not use it.) Items: `title` "Company: Title", `region` ("Anywhere in the World", "USA Only"), `country`, `type`, `pubDate`, `expires_at`, entity-encoded HTML `description`, `guid` (the job page). The old programming feed was stale (newest item three weeks old). |
| Hacker News "Who is hiring?" | `GET https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=5`, then `GET /api/v1/items/{id}` | Verified 2026-12-05: the search lists the monthly threads newest first ("Ask HN: Who is hiring? (December 2026)", and "Who wants to be hired?" beside it); the item has every top-level comment in `children` with `id`, `created_at` and HTML `text` (links entity-encoded, `&#x2F;`). Public API, no key. Posts are written by the companies themselves. Read by code (`parseHnPost`), not P6: the first line "Company \| Role \| Place \| REMOTE \| Pay \| URL" gives company, roles, remote text and links; only posts with a remote part that is not onsite or in person are kept, and only for 7 days after they were written. Apply goes to the first careers or ATS link in the post, else the first link, else the comment. |

## 5. Tier 3: aggregator APIs (optional, need keys)

Off unless the env key is set. Use small daily query budgets so the free quota lasts the month.

| Source | Endpoint | Free tier (as reported Oct 2026, verify) | Budget per daily run |
|---|---|---|---|
| Adzuna | `GET https://api.adzuna.com/v1/api/jobs/{country}/search/{page}?app_id=&app_key=&what=&max_days_old=7` | No numbers published; "the free tier is intended for evaluating the API". No Bangladesh. | Not used (DECISIONS.md, 2026-12-05) |
| JSearch (RapidAPI) | `GET https://jsearch.p.rapidapi.com/search-v2?query=&date_posted=week&work_from_home=true&country=` with headers `x-rapidapi-key` and `x-rapidapi-host` | 200 requests a month on the Basic plan, no card (the response headers count down). Google for Jobs (LinkedIn, job boards, company sites). | 5 calls |

JSearch queries come from the search profile: each person's first three target titles plus "remote", in the country they live in, five a run, a different slice each day when there are more (`jsearchQueries`). `/search` was retired; `/search-v2` has no post date, pay or country fields, so jobs are dated by first sight. Built in `src/lib/sources/feeds.ts` (`jsearch`), on when `JSEARCH_API_KEY` and `JSEARCH_HOST` are set.

## 6. Company discovery (finding lesser-known companies)

Companies table grows from these inputs, in order of value:

1. **Apply links in tier 2 and 3 jobs** that point to a supported ATS (section 3). Biggest source.
2. **HN "Who is hiring?"** careers links.
3. **remoteintech/remote-jobs** on GitHub: a community directory of remote-friendly tech companies (ISC license, one Markdown file per company with YAML frontmatter; check `CONTRIBUTING.md` for the current schema). Import company name and website, then run ATS detection. Re-sync weekly. Built (2026-12-05): `pnpm companies:import` (`scripts/import-companies.ts`, weekly workflow `companies-weekly.yml`) reads the directory as one tarball, adds new companies with `discovered_via` remoteintech, and keeps only confirmed boards.
4. **Seed file in this repo**: `data/companies.seed.json`, a list of `{ name, website, ats, slug }` that contributors can extend by pull request. Each board was checked with a real request and its postings name the company (DECISIONS.md, 2026-11-03).
5. **Manual add** in the Companies screen.

Each company row tracks `discovered_via`, `first_seen_at`, and `open_roles_count`. "Lesser-known" is approximated (no source labels this): a company is boosted when it is not in `data/well-known-companies.json` (a short list of large, famous employers, editable) and has under 500 open roles. The daily run applies the list to every company before it fetches (`markWellKnown`), whichever way the company was found; the open roles are the count from its last crawl, and a company never crawled counts as small. Pratik can mute any company.

**Crawl budget per run:** all companies with a matching role in the last 30 days, plus a rotating slice of the rest so every company is checked at least once every 3 days. Default cap 400 companies per run. With 1 request/second per host and different hosts in parallel (max 4 concurrent hosts), this fits in a few minutes.

## 7. Normalized job

```ts
type NormalizedJob = {
  source: string;               // adapter id
  tier: 1 | 2 | 3;
  sourceJobId: string;          // id within the source
  companyName: string;
  companyWebsite?: string;
  atsType?: string; atsSlug?: string;
  title: string;
  descriptionHtml: string;      // sanitized before storage
  descriptionText: string;
  applyUrl: string;
  canonicalUrl: string;         // url with tracking params stripped
  locationRaw: string;
  workplace: "remote" | "hybrid" | "onsite" | "unknown";
  remoteScope: RemoteScope;     // see section 9
  employmentType?: "full_time" | "part_time" | "contract" | "internship" | "temporary";
  salary?: { min?: number; max?: number; currency: string; period: "year" | "month" | "hour" | "day"; annualUsdMin?: number; annualUsdMax?: number; source: "structured" | "parsed_text" };
  postedAt?: Date;              // only when reliable, see section 8
  postedAtSource: "source_field" | "jsonld" | "first_seen" | "unknown";
  attribution?: { label: string; url: string };   // tiers 2 and 3
  raw: unknown;                 // kept for debugging, trimmed
};
```

## 8. Dates and the 7-day rule

- Use the source's own publish or create date when it exists and is a real post date.
- Greenhouse `updated_at` changes when a job is edited, so it is not a post date. Use `first_published` (present on every posting checked); otherwise fall back to `first_seen_at`.
- `first_seen_at` is when our crawler first saw the job. It is reliable only after a company has been tracked for at least one previous run. So: **on the first crawl of a newly added company, jobs without a real post date are stored but not shown as fresh.** From the second crawl on, a job first seen today counts as posted today.
- Remotive delays listings 24 hours; its dates are still the original publish dates.
- Remotive is left out while `OPEN_SIGN_IN` is on (2026-12-05): its terms forbid showing its jobs to collect signups, and an app open to sign-ups showing them could be read that way. Its stored jobs are closed on the next run.
- A job is in the feed if `postedAt >= now - 7 days`. Jobs that disappear from their source are marked closed (`closed_at`) and hidden.

## 9. Remote eligibility (critical for working from Bangladesh)

Many "remote" jobs are limited to one country or region. Every job gets a `RemoteScope`:

```ts
type RemoteScope = {
  kind: "worldwide" | "regions" | "countries" | "unknown";
  regions?: string[];           // "EMEA", "APAC", "Americas", "Europe", ...
  countries?: string[];         // ISO 3166-1 alpha-2
  timezones?: { minUtcOffset: number; maxUtcOffset: number } | null;
  notes?: string;               // "must overlap 4 hours with US Eastern"
  confidence: "structured" | "parsed" | "llm";
};
```

Order of evidence: structured fields from the source (Himalayas, Ashby, JSON-LD `applicantLocationRequirements`), then rules on the location string ("Remote - US" means countries=[US]; "Remote (Worldwide)" means worldwide; "Anywhere" means worldwide), then the LLM (P4) reading the description for phrases like "must be based in", "US citizens only", "authorized to work in". Eligibility test: worldwide, or his country is in `countries`, or his region is in `regions`, and the timezone window fits his max difference. Anything else unresolved goes to the "Eligibility unclear" group.

## 10. Dedupe

Two jobs are the same when any of these match:
1. Same `canonicalUrl`.
2. Same ATS type and ATS job id.
3. Same normalized company name + normalized title + similar location, and posted within 14 days of each other. Normalization: lowercase, strip punctuation, remove "Inc", "Ltd", "LLC", "GmbH"; titles drop seniority-neutral noise like "(Remote)".

Keep the highest tier; merge in missing fields (for example salary from a board when the ATS omits it, tagged `source: board`).

## 11. Staffing agencies

Agencies often repost the same role many times. Flag a company as a staffing agency when the LLM (P4) says so with reasons, or when it is in `data/staffing-agencies.json`. Hidden by default; shown with a toggle.

## 12. Salary

- Prefer structured fields (Ashby compensation, JSON-LD `baseSalary`, board salary fields).
- Otherwise parse from description text with a tested parser (ranges like "$120k to $150k", "USD 6,000/month", "€70.000"). Never let the LLM invent salary; it may only extract numbers that appear in the text, and the parser checks that the numbers exist in the source text.
- Convert to approximate annual USD with daily exchange rates from a free ECB-based rates API, fetched once per daily run (so at most once a day). Label the converted figure "approx." in the UI. Verified 2026-12-05: `GET https://api.frankfurter.dev/v1/latest?base=USD`, free, no key; `rates` are units of each currency per 1 USD, dated the last ECB working day (fixture `tests/fixtures/fx/frankfurter-latest-usd.json`); `api.frankfurter.app` now redirects there. A currency the rates do not list, or a day the rates cannot be fetched, leaves that pay unknown in dollars.
- Text parser currencies (written before the number): USD (`$`, `US$`, `USD`), EUR (`€`, `EUR`), GBP (`£`, `GBP`), CAD (`CA$`, `C$`), AUD (`A$`, `AU$`), NZD, HKD, SGD (`S$`), CHF, SEK, NOK, DKK, PLN. Thousands with a comma or a dot ("€70.000"). Indian lakh grouping ("₹12,00,000") and amounts with the currency only after them stay unknown for now.

## 13. Etiquette and failure handling

- User-Agent: `OurJob/<version> (+<repo url>)`.
- Max 1 request/second per host (stricter where a source asks: Workable 1 per 3 s, Remotive max 4 runs a day).
- Retries: 3 with exponential backoff and jitter on 429 and 5xx; respect `Retry-After`.
- A failing source or company is logged in `pipeline_runs.errors` and skipped. After 5 consecutive failures, a company is paused and shown in the Companies screen.
- Cache raw responses per run so a crash and rerun does not refetch.
