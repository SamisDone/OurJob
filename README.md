# OurJob

A free, open-source, self-hostable job search workspace. It keeps a master profile built from your CV, LinkedIn export, GitHub and portfolio; tailors your CV to a job description and gives you LaTeX to open in Overleaf; shows an explainable, estimated ATS match; and every morning lists fresh remote jobs from companies' own career pages and remote job boards.

Anyone can try the demo without an account: it tailors the made-up CV of Nadia Chowdhury to any job post. With `OPEN_SIGN_IN=1`, any Google account can sign in; every person adds their own free Gemini API key in Settings, so their CV goes to Google under their own account and the deployment pays nothing (see [DECISIONS.md](DECISIONS.md), 2026-12-05, and the privacy page at `/privacy`).

Status: in use; see [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md).

[![A CV tailored to one job in the demo, with its estimated ATS match. Click to watch the 2-minute video.](docs/showcase/poster.jpg)](docs/showcase/ourjob-showcase.mp4)

**[Watch the 2-minute tour](docs/showcase/ourjob-showcase.mp4)** (MP4, no sound): the demo tailoring a CV, the match score, the LaTeX, then the daily job feed, the tracker, companies, the dark theme and the phone layout.

![Today: fresh remote jobs ranked by fit, with pay, post date and a match score](docs/screenshots/today.png)

| | |
|---|---|
| ![A CV tailored to one job, with its estimated ATS match](docs/screenshots/tailor.png) | ![The tracker, from saved to offer](docs/screenshots/tracker.png) |
| **Tailor:** your CV rewritten for one job from your own experience, the LaTeX ready for Overleaf, and an estimated ATS match that shows its work. | **Tracker:** the jobs you saved and applied to, with notes and the CV you sent. |
| ![The companies the daily search checks](docs/screenshots/companies.png) | ![Today on a phone, in the dark theme](docs/screenshots/today-phone.png) |
| **Companies:** whose own job boards the search checks, and where each one came from. | **On a phone,** in light or dark. |

Every person, company and job in these pictures and in the video is made up. `README_SHOTS=1 pnpm exec playwright test tests/e2e/readme-shots.spec.ts --project=desktop --workers=1` takes them again.

## Run it locally

Requirements: Node.js 22 or newer, pnpm 10, Docker (for a local Postgres).

```sh
pnpm install
docker run -d --name ourjob-pg -e POSTGRES_USER=ourjob -e POSTGRES_PASSWORD=ourjob -e POSTGRES_DB=ourjob -p 5433:5432 postgres:17-alpine
cp .env.example .env.local      # then fill in DATABASE_URL, AUTH_SECRET, KEYS_SECRET, Google OAuth and ALLOWED_EMAILS
pnpm db:migrate
pnpm dev
```

Open http://localhost:3000 for the landing page and the demo, http://localhost:3000/design for the style tile. After signing in, add your own Gemini key in Settings.

## Commands

```sh
pnpm dev            # run the app
pnpm lint
pnpm typecheck
pnpm test           # unit tests (Vitest)
pnpm test:e2e       # Playwright, against a production build
pnpm db:generate    # Drizzle migrations from src/lib/db/schema.ts
pnpm db:migrate
pnpm db:migrate:prod   # production database, see Deploy
pnpm preview:ui     # the redesigned Today and Tailor screens, signed in as a fictional person
```

### Preview the redesigned screens

With Docker running, from this folder:

```sh
docker start ourjob-pg
pnpm preview:ui
```

A browser window opens on `/preview/today` and `/preview/tailor` (`/preview/tracker` and `/preview/companies` work too), signed in as the fictional Nadia Chowdhury. No Google sign-in, API key or `.env.local` is needed: the script starts `next dev` with a throwaway secret and the mock LLM, and mints the session cookie the same way the e2e tests do. Add `?state=loading`, `empty`, `error` or `late` to Today, and `?state=paste` or `working` to Tailor. For the phone layout, open DevTools and pick a phone in the device toolbar. Close the window to stop. If it says another dev server is running, stop that one first (`pnpm dev` in this folder).

## Self-host it

About 45 minutes, and free: every service below has a free plan that is enough for one person or a small group. You need a GitHub account, and you create accounts on Neon, Vercel and Google Cloud on the way. Do the steps in this order.

### 1. Fork

Fork this repository on GitHub. Vercel deploys from your fork, and its GitHub Actions run the daily job search.

### 2. Database (Neon)

1. Create a Neon project in the region _AWS Asia Pacific (Singapore)_, next to the app's functions (`vercel.json` sets `sin1`). If most of your users are elsewhere, pick a region near them and change `regions` in `vercel.json` to the Vercel region next to it.
2. From _Connect_, copy two connection strings: the **pooled** one (connection pooling on, the host contains `-pooler`) for the app and the daily search, and the **direct** one (pooling off) for migrations.
3. On your machine, in your clone of the fork, run `pnpm install`, then create `.env.production.local` (git-ignored) with one line, `DATABASE_URL_UNPOOLED=<the direct string>`, and run `pnpm db:migrate:prod`. It reads only that file and refuses a local database. Run it again whenever you update and a new file appears in `drizzle/`.

### 3. Two secrets

Generate two random values and keep them in a password manager:

- `AUTH_SECRET`: `npx auth secret` or `openssl rand -base64 32`. Signs sessions. Do not reuse a local one.
- `KEYS_SECRET`: `openssl rand -base64 32`. Encrypts each person's Gemini key. Changing it later means everyone adds their key again.

### 4. Google sign-in

In [Google Cloud Console](https://console.cloud.google.com/), create a project, then open _Google Auth Platform_ (under _APIs & Services_):

1. **Branding:** an app name, your support email and a developer contact email.
2. **Audience:** _External_. While the status is _Testing_, only the test users you add here can sign in (up to 100). To let anyone sign in, press _Publish app_: with only the basic scopes (email, profile) Google does not ask for verification.
3. **Clients:** create a client of type _Web application_. You will fill in its addresses in step 6, once Vercel gives you one. Copy the client ID and secret.

### 5. Deploy (Vercel)

Import your fork in Vercel (it detects Next.js and pnpm). Before the first deploy, add these environment variables for the **Production** environment:

| Variable | Value | Needed |
|---|---|---|
| `DATABASE_URL` | Neon **pooled** string | yes |
| `AUTH_SECRET` | from step 3 | yes |
| `KEYS_SECRET` | from step 3 | yes |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | from step 4 | yes |
| `ALLOWED_EMAILS` | comma-separated Google emails of the owners: always allowed in, the only ones who see the storage use and can press Run search now | yes |
| `OPEN_SIGN_IN` | `1` to let any verified Google account sign in | optional |
| `MAX_USERS` | accounts allowed with open sign-in, default 50 | optional |
| `LLM_PROVIDER` | `gemini` | yes |
| `LLM_MODEL` | `gemini-3.5-flash-lite` | yes |
| `LLM_FALLBACK_MODEL` | `gemini-3.8-flash` | yes |
| `LLM_THOROUGH_MODEL` | `gemini-3.8-flash`, offered in Settings for tailoring | optional |
| `LLM_RPM` | requests per minute to stay under, default 8 | optional |
| `GEMINI_API_KEY` | a key from [Google AI Studio](https://aistudio.google.com/apikey); used only by the public demo, never for real people's data | for the demo |
| `DEMO_PER_VISITOR`, `DEMO_DAILY_LIMIT` | demo live runs per visitor and per day, defaults 3 and 40 | optional |
| `GITHUB_TOKEN` | a token with no scopes; raises GitHub's limits when people import their GitHub profile | optional |
| `GITHUB_DISPATCH_TOKEN`, `GITHUB_REPO` | for the Run search now button, see step 8 | optional |

Leave out `ENABLE_DESIGN_TILE` (so `/design` stays a 404), `AUTH_URL` and `AUTH_TRUST_HOST` (Auth.js reads the host from Vercel's headers). Then deploy and note the address, for example `https://<your-app>.vercel.app`.

### 6. Finish Google sign-in

Back in the Google client from step 4, add:

- Authorized JavaScript origin: `https://<your-app>.vercel.app`
- Authorized redirect URI: `https://<your-app>.vercel.app/api/auth/callback/google`

The same client can also hold `http://localhost:3000` entries for local development. Sign-in works only on the production address: Vercel's preview deployments get a new host each time, which Google does not know.

### 7. The daily job search (GitHub Actions)

The search runs every day at 00:30 UTC as the workflow `.github/workflows/daily-jobs.yml`. In your fork:

1. Open the _Actions_ tab and enable workflows: GitHub turns off scheduled workflows in new forks.
2. In _Settings > Secrets and variables > Actions_, add the secrets `DATABASE_URL` (the Neon pooled string) and `KEYS_SECRET` (the same value as in Vercel). If you set `OPEN_SIGN_IN`, add it as a repository **variable** too.
   Optional: for Google for Jobs listings through JSearch, subscribe to the free Basic plan of [JSearch on RapidAPI](https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch) and add the secrets `JSEARCH_API_KEY` (your RapidAPI key) and `JSEARCH_HOST` (`jsearch.p.rapidapi.com`). The search uses 5 of its 200 monthly requests a day.
3. Run it once by hand: _Actions > Daily jobs > Run workflow_. A run takes several minutes; the workflow stops one at 30. Jobs appear on Today for every person with a confirmed profile, and are scored by the model for those who have added a Gemini key.

To change the time, edit the `cron` line in the workflow (it is in UTC).

A second workflow, _Companies weekly_ (`.github/workflows/companies-weekly.yml`), adds remote-friendly companies from the [remoteintech directory](https://github.com/remoteintech/remote-jobs) every Sunday and finds their job boards, so the daily search checks them too. It uses the same `DATABASE_URL` secret. Run it once by hand after the first daily run: the first import visits about 870 company sites and takes about 30 minutes; later weeks only check new companies.

### 8. Run search now (optional)

Owners can start a search from the Today screen. Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens) for your fork only, with the repository permission _Actions: Read and write_. In Vercel, set `GITHUB_DISPATCH_TOKEN` to the token and `GITHUB_REPO` to `<owner>/<repo>`, then redeploy.

### 9. First sign-in

1. Open your address and sign in with an email from `ALLOWED_EMAILS`.
2. In _Settings_, add your own Gemini key (free, from Google AI Studio). Every model call about you uses it.
3. Add your CV and any of your LinkedIn PDF, GitHub and portfolio, check the profile and confirm it.
4. Set your search preferences in _Settings_ (country, time zone, minimum pay). The next daily search uses them.
5. Open _Companies_ to see whose job boards are checked. Add one by pasting its careers page: OurJob finds the board on Greenhouse, Lever, Ashby, Workable, SmartRecruiters or Recruitee, or reads the careers page itself when it publishes its jobs for search engines.

Check that `/design` answers with a 404, how the daily searches went in _Settings > Daily search_, and, in _Settings > Storage_, how much of Neon's free 1 GB is used. Each daily search deletes closed jobs older than 90 days that nobody saved or tailored.

### Update

Pull the latest `main` into your fork (_Sync fork_ on GitHub). If the update adds a file to `drizzle/`, run `pnpm db:migrate:prod` before Vercel deploys it. Read [DECISIONS.md](DECISIONS.md) for anything that needs a new variable.

## Contributing

Adding a company to watch or a new job source is a small, self-contained change. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Docs

Product and engineering docs live in [docs/](docs/). Decisions and their reasons are in [DECISIONS.md](DECISIONS.md).

## License

MIT. The CV template is based on Jake Gutierrez's resume template (MIT). The CV preview uses Latin Modern Roman under the GUST Font License (see `src/fonts/latin-modern/`).
