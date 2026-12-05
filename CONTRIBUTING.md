# Contributing

Thanks for helping. The two most useful contributions are more companies to watch and more job sources. Both are small, self-contained changes.

Before you start: `pnpm install`, a local Postgres (see "Run it locally" in the [README](README.md)), and `pnpm lint`, `pnpm typecheck` and `pnpm test` passing on `main`.

## Ground rules

- **Never scrape.** Jobs come only from a company's own job board API, or from a job board's official API or feed, used under its terms (attribution, their apply link, their rate limits). No HTML scraping of LinkedIn, Indeed, Glassdoor or any site whose terms forbid it. See [docs/JOB_SOURCES.md](docs/JOB_SOURCES.md).
- **Code against reality.** Make one real request, save the response as a fixture in `tests/fixtures/`, and write the adapter and its tests against that file. Never code from remembered field names.
- **Tests never call real APIs.** They read fixtures and use the mock LLM provider.
- **No personal data.** Fixtures with a person in them use a fictional one.
- **Be polite.** All fetching goes through the polite HTTP client (`src/lib/http/polite.ts`): one request a second per host, backoff on 429 and 5xx, and a User-Agent naming this repo.
- **Copy:** sentence case, plain verbs, no em dashes. Details in [docs/DESIGN.md](docs/DESIGN.md), "Writing".
- Log any non-obvious choice in [DECISIONS.md](DECISIONS.md) with the date and the reason.

## Add a company

The quickest way, on your own deployment: _Companies > Add a company_, paste the careers page, check the board it finds and track it. That changes only your database. To add a company for everyone who runs OurJob, add it to the seed file as below.

Companies whose job board runs on a supported ATS (Greenhouse, Lever, Ashby, Workable, SmartRecruiters or Recruitee) go in [`data/companies.seed.json`](data/companies.seed.json), kept in alphabetical order:

```json
{
  "name": "Example Co",
  "website": "https://example.com",
  "ats": "greenhouse",
  "slug": "exampleco"
}
```

1. **Find the board.** Open the company's careers page and follow an "Apply" link. The address names the ATS and the slug:
   - Greenhouse: `boards.greenhouse.io/<slug>` or `job-boards.greenhouse.io/<slug>`
   - Lever: `jobs.lever.co/<slug>`
   - Ashby: `jobs.ashbyhq.com/<slug>`
   - Workable: `apply.workable.com/<slug>`
   - SmartRecruiters: `jobs.smartrecruiters.com/<slug>` (the slug is case-sensitive, for example `SmartRecruiters`)
   - Recruitee: `<slug>.recruitee.com`
2. **Check it answers.** One request to the board's public API should return JSON with jobs in it:
   - `https://boards-api.greenhouse.io/v1/boards/<slug>/jobs`
   - `https://api.lever.co/v0/postings/<slug>?mode=json`
   - `https://api.ashbyhq.com/posting-api/job-board/<slug>`
   - `https://apply.workable.com/api/v1/widget/accounts/<slug>`
   - `https://api.smartrecruiters.com/v1/companies/<slug>/postings`
   - `https://<slug>.recruitee.com/api/offers/`
3. **Prefer companies that hire remotely** and, if you can, lesser-known ones that pay well. The famous names are easy to find elsewhere.
4. Run `pnpm test`: a test checks that the file parses, is in alphabetical order and has no company or board twice.

The next daily run picks the company up. A company whose careers page is not on a supported ATS but publishes schema.org `JobPosting` data for search engines is read through its careers page (the `careers-jsonld` adapter); it cannot go in the seed file, but the weekly import and the Companies screen find it. Companies listed in the [remoteintech directory](https://github.com/remoteintech/remote-jobs) are imported every week with their boards found automatically (`pnpm companies:import --dry-run --limit=20` shows what it finds), so adding a remote company there helps this project and others. A company famous enough that everyone already watches it can also go in `data/well-known-companies.json`: for people who ask for lesser-known companies in their search preferences, the feed ranks those a little higher than the famous ones.

## Add a job source

There are two kinds of adapter, both under `src/lib/sources/`:

| Kind | File | Shape | Examples |
|---|---|---|---|
| A company job board (tier 1) | `boards.ts` | `BoardAdapter`: `url(slug)` and `parse(json)` to `Posting[]`, or `fetchPostings` when a board needs more than one request; `normalizePosting` does the rest | Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee |
| A careers site with JobPosting data (tier 1) | `careers-jsonld.ts` | a `BoardAdapter` whose slug is the careers page URL | any company site that publishes JSON-LD |
| A job board or feed (tier 2) | `feeds.ts` | `FeedAdapter`: `fetch(ctx)` to `NormalizedJob[]`, through `ctx.http` | Himalayas, Jobicy, Remotive |
| An aggregator with a key (tier 3) | `feeds.ts` | a `FeedAdapter` with `tier: 3` and `enabled(ctx)`, which is off without its key | JSearch |

Steps:

1. **Read the source's terms** and write down in `DECISIONS.md` what they allow: attribution, linking back, how often you may call, whether the jobs may be shown to signed-in users. If the terms forbid our use, stop there.
2. **Save a real response.** Make one request and save it in `tests/fixtures/sources/<source>/` (trim it to a handful of jobs if it is large). Also save an error or empty answer if the source has one.
3. **Write the adapter** against the fixture. Rules that matter:
   - `postedAt` only from a real publish or create date, never an "updated" date. If there is none, leave it out (the job is then dated by when we first saw it, and shown as such).
   - Salary only from what the source states. Leave it out when absent; never guess.
   - Keep the source's apply link, and for third-party boards set `attribution` to the job's page on that board, so the job card can credit it.
   - Read location and remote scope from structured fields first (`hints`), then the text.
4. **Register it** in `ADAPTERS` or `FEEDS`, and add its type to `AtsType` or `FeedId`.
5. **Test it** in `tests/unit/sources/` against the fixture: the number of postings, one posting's fields in full, dates, pay, and how an unexpected or empty answer is handled.
6. **Run the pipeline locally** without writing to the database: `pnpm jobs:daily --dry-run --limit-companies=5`.

When the same job shows up in several sources, dedupe keeps the company's own posting (tier 1) and lists the others as "Also on". You do not need to handle that in the adapter.

## Pull requests

Small and focused, one change per pull request, with `pnpm lint`, `pnpm typecheck` and `pnpm test` passing. For UI changes, include screenshots at 1440 and 390 px wide, in light and dark.
