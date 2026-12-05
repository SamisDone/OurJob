# Design

Pratik cares about good design. This doc is the design system and the screen-by-screen UX. Follow it exactly; when something is missing, decide in the spirit of the principles below and log it in `DECISIONS.md`.

## 1. Concept: warm ink, set like a document

OurJob is built on shadcn/ui components but does not look like a shadcn template. It reads like a well-set document: warm off-white paper and warm near-black ink, headings in a reading serif, plain text in a sturdy grotesk, and one petrol accent for the thing to do next. The product earns its character from what it shows (real jobs, his CV, honest scores) and from type, not from decoration or a metaphor.

- **shadcn behavior, our look.** shadcn/ui on Radix (style nova), CSS variables on. Components keep their structure and behavior; the theme (colors, fonts, radius) is ours, and component classes change only where the type system or section 8 needs it.
- **Ink, petrol and status.** Surfaces and text are warm neutrals. Petrol means "act here": the main button, the selected place, links, focus and "New". Green, amber and red appear only for their status meanings.
- **Calm and roomy.** 16 px body text, comfortable table rows, wide page padding, one primary button per view, details on demand.

(Changed 2026-10-29 from "index card and ballpoint", which Sam and Pratik found confusing and cramped, and on 2026-12-05 from the stock shadcn look, which read as a template. See DECISIONS.md.)

## 2. Principles

1. **The job description is the working document.** Show what matched and what is missing in the job post itself; do not hide matching inside a score.
2. **Evidence over vibes.** Every score shows its reasons on the same screen. No score without a "why".
3. **Quiet chrome, clear content.** Navigation and controls recede; job titles, CV text and scores carry the page.
4. **One step to the next action.** From any job: tailor, open, save, dismiss, each one click or one key.
5. **Honest states.** Unknown pay says "Not listed". Unclear eligibility says so. Estimates say "estimated".
6. **Plain labels.** "88, Strong match", not "Fit 88". "You're missing", not "Gaps".

## 3. Tokens

The theme lives in `src/app/globals.css` as shadcn/ui CSS variables (`:root` and `.dark`), exposed to Tailwind with `@theme inline`. `components.json` records the shadcn setup (style `radix-nova`, CSS variables on, icon library `lucide`); its base color only matters when the CLI adds a component, and the theme values below replace it. Never hard-code colors in components; use the theme classes (`bg-background`, `text-muted-foreground`, `bg-success-soft`, ...).

### Color

Every theme value is a hex in `:root` and `.dark` (border and input in dark use a translucent oklch), so the contrast test can read it.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--background` | `#FCFBF8` | `#110F0D` | Page: warm off-white, warm near-black |
| `--foreground` | `#1D1713` | `#F1EEEA` | Ink |
| `--card`, `--popover` | `#FEFEFC` | `#1A1614`, `#1C1916` | Real layers and objects |
| `--muted`, `--secondary` | `#F3F0EB` | `#25211E` | Quiet fills (table headers, selected chips) |
| `--muted-foreground` | `#69625B` | `#ADA7A0` | Secondary text, AA on page, card and muted |
| `--border`, `--input` | `#E2DDD8`, `#D5D0C9` | 11 %, 17 % of the ink | Lines and field edges |
| `--primary` | `#035A69` on `#FBFAF7` | `#7FBDC8` on `#04191E` | Petrol: the main action |
| `--sidebar` | `#F7F5F1` | `#0D0B09` | Sidebar, a step off the page |

Four status colors, each a text color and a soft background, in both themes:

| Token | Light (text on soft) | Dark (text on soft) | Means |
|---|---|---|---|
| `--success`, `--success-soft` | `#107D32` on `#E9F7EE` | `#3FCF6E` on `#0F2A19` | Strong match, open to you, applied, matched keywords |
| `--warning`, `--warning-soft` | `#A35200` on `#FFF4E0` | `#F5A524` on `#2E2008` | Partial match, unclear location, late search |
| `--destructive`, `--destructive-soft` | `#C4232E` on `#FDECEC` | `#FF6369` on `#3A1416` | Missing skills and keywords, errors, delete |
| `--info`, `--info-soft` | `#035A69` on `#E0F2F6` | `#86C3CE` on `#0F2B31` | Petrol as text: new jobs, links, focus (`--ring` is `--info`) |

Rules:
- Use color only for these meanings, and petrol only for "act here" (primary, info). Everything else stays in the warm neutrals: no colored headings or decorative fills.
- Badge has a variant for each (`success`, `warning`, `destructive`, `info`), plus the stock `default`, `secondary` and `outline`. Alert has `default`, `destructive` and `warning`.
- Never signal by color alone: a status badge always has words ("Strong match", "Missing"), and highlights in the job post carry "matched keyword" or "missing keyword" in their accessible name.
- Every status pair passes WCAG AA (4.5:1) as text on its soft background and on the page, card and popover backgrounds, in both themes, and so do ink, muted text and the primary button label. `tests/unit/design/tokens.test.ts` enforces it.
- The CV preview stays a white sheet with black type in both themes (`--cv-paper`, `--cv-ink`), because it shows what prints.

### Type

- **Text:** Schibsted Grotesk for all UI text (`font-sans`, `--font-schibsted`).
- **Headings:** Newsreader (`font-heading`, `--font-newsreader`, optical sizes on) at medium weight with normal tracking, for page titles (`text-3xl`), section titles (`text-xl`), dialog and sheet titles, the wordmark and the ATS score number. Small labels (step titles, tracker columns, table headers) stay in Schibsted Grotesk.
- **Numbers:** in the text's own font and figures. Geist Mono is only for the LaTeX source view and keyboard keys.
- All three load with `next/font/google`.
- **CV preview:** Latin Modern Roman (the same design as the Computer Modern his template renders in Overleaf). The HTML preview mirrors `templates/resume-sample.tex`: small-caps name, section rules, one-line role headings with italic dates on the right, bold key phrases, italic `Tech:` lines.

Sizes are Tailwind's defaults. Body text is 16 px (`text-base`). Table text is 14 px (`text-sm`) at the smallest; nothing a person reads to decide is smaller than 14 px. Page titles are Newsreader `text-3xl` medium. Body line length max 72 characters. Sentence case everywhere. No all-caps labels.

### Space, radius, elevation

- Page padding: 24 px on phones, 32 px from `md`, 40 px from `lg` (`Page` in `src/components/shell/page-states.tsx`). Wide pages (tables, the tailor workspace) go up to 1440 px; reading pages to 1024 px.
- Table rows are about 56 px tall (`h-14` cells), with 16 px cell padding.
- Radius is 6 px (`--radius: 0.375rem`), tighter than shadcn's default; elevation is shadcn's default. Cards and tables use borders; popovers, menus and sheets use the stock shadows.
- Parts of a page are `PageSection`s: an h2, one muted sentence, then the content, separated by space (48 px). No Card frame around a section and no box inside a box. Cards are only for real objects you move or pick (tracker cards, choice cards); Alerts only for warnings.

### Motion

- shadcn's stock motion (tw-animate-css) for dialogs, sheets, menus and toasts. Nothing else animates on its own.
- Other motion only answers an action: a sheet opening, a card moving between tracker columns, a toast confirming.
- No entrance animations on page load. No hover lifts.
- `prefers-reduced-motion`: all motion becomes instant.

## 4. App shell

```
Desktop (>= 768 px)
┌──────────────┬──────────────────────────────────────────────────┐
│ OurJob       │ [≡] | Today                       [Search  Ctrl K] │
│ Search       ├──────────────────────────────────────────────────┤
│  Today       │ Page title                                         │
│  Tailor      │ One sentence on what the page is for.              │
│  Tracker     │                                                    │
│ You          │                                                    │
│  Profile     │                                                    │
│  Settings    │                                                    │
│              │                                                    │
│ [avatar] Name│                                                    │
└──────────────┴──────────────────────────────────────────────────┘

Mobile (< 768 px): the same Sidebar opens as a sheet from the header's menu button.
```

- One shell for every signed-in page, onboarding and the signed-in 404 included. Only sign-in and the dev-only style tile have no shell. It never re-mounts or flashes between pages.
- **Sidebar:** the shadcn `Sidebar` with `collapsible="icon"`, a `SidebarRail`, and `SidebarInset` for the page. The top of the sidebar is "OurJob" set as text (no logo mark), hidden when collapsed. Groups "Search" (Today, Tailor, Tracker, Companies) and "You" (Profile, Settings). Lucide icons. Collapsed, items show tooltips. The open or collapsed state is remembered in shadcn's `sidebar_state` cookie, read on the server so the first paint has the right width. `Ctrl/Cmd + B` toggles it.
- **Header:** `SidebarTrigger`, a vertical separator, breadcrumbs (the section, then the detail page: "Tailor / Tailored CV", "Today / Job", "Profile / Set up"), and a search button on the right that opens the command palette.
- **Active item on every route:** detail pages light up their parent (`/jobs/[id]` is Today, `/tailor/[id]` is Tailor), onboarding lights up Profile, and the 404 lights up nothing.
- **Mobile:** the Sidebar's built-in sheet, opened from the header. Choosing a page closes it.
- Pages that need a confirmed profile still open: an `Empty` state, "Finish your profile first.", one sentence on why the page is empty, and "Continue onboarding" (to the review step when a draft profile exists). Screens not built yet are hidden: no nav entry, no placeholder page, and their address shows the signed-in 404. Build phases never appear in product copy.
- **Account menu** in the sidebar footer: a `DropdownMenu` on a large `SidebarMenuButton` with his Google avatar (initial as fallback), name and email. It holds the email, "Settings", a "Theme" submenu (System, Light, Dark) and "Sign out".
- **Sign out:** no confirmation (nothing is lost). It clears the client data cache, ends the session and lands on /sign-in with a quiet "Signed out." note. It is a plain menu item or an outline button, never destructive.
- **Theme:** next-themes with `attribute="class"`, System by default, Light or Dark by choice, stored under `ourjob-theme`.
- **Command palette** (`Ctrl/Cmd + K`, shadcn `Command` in a dialog): jump to pages, "Tailor CV", "Run search now" (only where Today shows the button: set up, and he is an owner; "Searching for jobs now", disabled, while a run is open; a toast once it has started), "Sign out", and his jobs. From 2 typed characters, after a 250 ms pause, a "Jobs in Today" group lists up to 8 jobs from his feed whose title or company has every typed word (the same rule as Today's filter box), best fit first, each with its match score, and opens the job page; its last item, "Show all matches on Today", opens `/today?q=` with the filter box filled in. A "Companies" group follows: up to 5 companies whose name or website has every typed word, names that start with it first, each with its job board ("Greenhouse", "Careers page") or "No job board", opening `/companies?q=` with the search box filled in and "All" selected. While the search runs, a muted "Searching your jobs and companies" row with a Spinner replaces the empty message.
- **Toasts:** Sonner, bottom right (bottom center on phones), 5 s, with Undo for dismiss and status changes.

## 5. Screens

Every page starts with a clear title and one sentence saying what the page is for (`PageHeader`), with that page's actions on the right. One primary (default variant) button per view; everything else is outline, ghost or in a menu. Details open on demand in a Sheet, Collapsible or Dialog instead of crowding the page.

### 5.1 Sign in
A plain page, no card: one left-aligned column (max 384 px) with "OurJob" set as text, the h1 "Sign in", one sentence ("Tailored CVs and fresh remote jobs, every morning.") and a full-width "Continue with Google". If the email is not allowed, a destructive Alert: "This account is not on the allowlist for this deployment. Ask the owner to add your email." With open sign-in, a muted line under the button: "Free. For people 18 and older. You add your own free Gemini key after signing in." and a Privacy link; when the account cap is reached the Alert says so and points to the demo. Under it, a link: "Try the demo without signing in".

### 5.2 Onboarding (a real sequence, so numbered steps are fine)
1. **Add your CV.** The page heading says what to do. The upload area stands alone, no card around it: a dashed drop zone with one line, "LaTeX (.tex), PDF, Word (.docx) or Markdown, up to 5 MB. Only you can see it.", and a "Choose a file" button. Dropping a file anywhere on the drop zone works; while a file is dragged over it, the line reads "Drop to upload". Under it: "Using Overleaf? Open Menu, then Download source, and upload the .tex file." and a link, "Paste your CV as text instead", that opens a text area. After upload, show extracted text preview with a "Looks right" check.
2. **Add more sources (optional).** LinkedIn PDF (with a short how-to: on your LinkedIn profile, More, then Save to PDF), GitHub username, portfolio URL. Each shows what was found ("12 public repos, 6 with READMEs").
3. **Review your profile.** The profile editor (5.8) in a guided mode. Conflicts first, as a short list to resolve.
4. **Set what you are looking for.** Pre-filled preferences from P5. Plain-language controls: "Where can you work from?" with country and timezone, "What kind of remote?" as a RadioGroup (Worldwide / My region / Also on-site in...).
5. **First search.** (Where "Run search now" is not set up, the last screen says the search runs once a day and links to Today.) Live progress ("Checking 214 companies... 38 jobs found, scoring the best ones") and jobs appearing as they are scored. Then go to Today.

A simple step indicator at the top: step names, the current one in the foreground color, done ones with a check. Done steps are links back to that step; future steps are muted text. Steps 2 onward have a Back button. On phones it is one line: "Step 4 of 5: What you want". Forms use the shadcn Field components with react-hook-form and zod.

Layout: inside the app shell like every signed-in page (Profile is the active nav item), at a 640 px reading width.

### 5.3 Today (the daily feed)

```
Today                                         Last search at 6:32 AM, 412 companies checked  [Run search now]
Fresh remote jobs from the last 7 days, ranked by how well they fit you.

[All 9] [Strong match 4] [Pay listed 7] [Saved 2]                               [Filter by role or company]
┌──────────────────────────────────────────────┬────────────────────┬────────────────┬────────────┐
│ Role and company                             │ Match ↕            │ Pay per year ↕ │ Posted ↕   │
├──────────────────────────────────────────────┼────────────────────┼────────────────┼────────────┤
│ Senior Backend Engineer  [New]               │ [88, Strong match] │ $95k to $130k  │ 2 days ago │
│ Lumen Labs  [New company]                    │                    │                │            │
└──────────────────────────────────────────────┴────────────────────┴────────────────┴────────────┘
```

- A Table built with TanStack Table (v9, `useTable` with the sorting feature): role and company, match (a Badge, "88, Strong match"), pay per year, posted. Sorted by match by default; match, pay and posted sort from their headers. Rows are about 56 px.
- Filters as an outline ToggleGroup with counts: All, Strong match (80 and up), Pay listed, Saved. A search box filters by role or company.
- "New" (info badge) on jobs new since the last visit; "New company" (outline badge) on companies first discovered in the last 14 days.
- On phones, pay and posted move under the title as one muted line, so the table fits 390 px.
- Clicking a row, or its title for keyboard users, opens the job in a Sheet on the right with labeled facts: Match, Where (with "Open to you", "Location unclear" or "Not open to you"), Pay ("Not listed" when unknown), Posted, Source (and "direct from the company" for tier 1). Then "Why it fits" (2 to 3 reasons) and "You're missing" (destructive badges). Footer: **Tailor my CV** (default) and **Open posting** (outline), plus Save and Dismiss icon buttons with tooltips (a job on the tracker shows its stage link instead).
- Match labels: 80 and up "Strong match" (success), 60 to 79 "Partial match" (warning), under 60 "Weak match" (secondary), unscored "Not scored yet" (outline).
- Keyboard: `j`/`k` move, `Enter` opens, `t` tailor, `o` open, `s` save, `d` dismiss (with Undo toast), `/` filter search. `j`/`k` move real focus between the title buttons; with the sheet open they show the next or previous job in it, and `t`, `o`, `s`, `d` act on the open job, or else the focused one. Keys do nothing while typing in a field or while a menu or another dialog is open. Dismissing a job on the tracker says so instead.
- Warning Alert when the last search finished more than 30 hours ago.

Empty state: "No new matches today. 412 companies checked at 6:32 AM. Add a company you like on the Companies page to watch it too." with a button "Add a company".

### 5.4 Tailor workspace

```
Tailor                                   [New job post] [Tailor again] [Export ▾] [Open in Overleaf]
Your CV for Senior Backend Engineer at Lumen Labs, ready to open in Overleaf.

┌ [Preview] [LaTeX] [Changes 3] ───────────────┐  ┌ Estimated ATS match ─────────┐
│ [Fit width] [100%] [125%]   Open full size   │  │ 74 out of 100   [↑ 20]        │
│ ┌──────────────────────────────────────────┐ │  │ Your master CV scores 54.     │
│ │                                          │ │  │ Required keywords  ▓▓▓▓▓░ 31.5│
│ │        CV on a white sheet               │ │  │ ...                           │
│ │                                          │ │  │ Matched 8: [Go] [PostgreSQL]  │
│ └──────────────────────────────────────────┘ │  │ Missing 4: [Terraform] ...    │
│ 1 page, US Letter                            │  └───────────────────────────────┘
└──────────────────────────────────────────────┘  ┌ Job post ───────────── Edit ──┐
                                                  │ ...we need Go and Terraform...│
                                                  └───────────────────────────────┘
```

- **Before tailoring:** a "Job post" section (no frame) with a Textarea for the job post ("Paste the full job post. Messy text from a select-all is fine."), `Ctrl/Cmd + Enter` to run, and **Tailor my CV** as the one primary button.
- **Progress:** a section with the named steps, "Reading the job" then "Tailoring your CV" (a check when done, a Spinner while running), and the result layout in skeletons. No spinner-only states.
- **After tailoring:** from 1280 px, the CV tabs on the left and a 400 px column on the right with the score section above the job post section, no frames. Below that, one column in this order: score, CV, job post.
- **Tabs:** Preview (the CV on a white sheet at true letter proportions, zoom Fit width / 100% / 125%, "Open full size" in a Dialog, page count), LaTeX (read-only Geist Mono with line numbers and Copy), Changes (reworded, moved, left out, with old wording struck through), Edit (every bullet under its role or project heading, each with an Edit button that turns it into a Textarea with Save and Cancel; `Ctrl/Cmd + Enter` saves, `Escape` cancels; refused wording shows a destructive Alert "This wording was not saved." with each reason, and the bullet stays as it was). The demo has no Edit tab.
- **Tailor again:** an outline button in the header opens a Dialog: Length (1 page / 2 pages) and Tone (Concise / Detailed) as outline ToggleGroups, Emphasis (optional) as an Input ("Lead with projects"), and **Tailor again**. It shows the same three steps, then opens the new CV; the old one stays in Recent. A failure shows a destructive Alert under the header.
- **Score section** (`ScoreCard`, no frame; the landing page puts a border around it because there it is a sample of the app): "Estimated ATS match", the number out of 100 with the gain over the master CV as a success badge, a Progress bar with points for each part of the score (`AtsReport.components`), then Matched (success badges) and Missing (destructive badges).
- **Job post section:** the job text in a bordered scroll area with matched words on a `--success-soft` wash and missing words on a `--destructive-soft` wash, as `<mark>` elements. No circles, no underlines.
- **Missing keyword actions:** on a saved CV each Missing badge is a menu button (badge look, chevron, 28 px tall, 36 px on touch screens) with "I have this" and "Not for this job". "I have this" opens a small Sheet: "Where have you used GraphQL?" with a Select of his roles and projects, "What you did with it" (one line, 10 to 300 characters, it becomes a bullet there) and "It is a" (skill category), then **Add and tailor again**. Saved to the master profile as `user_added` (the skill, that item's tech line, his line as a bullet), then the CV is tailored again. "Not for this job" hides it for this CV; a muted line "Hidden for this job: X." with "Show it again" sits under the list.
- **Open in Overleaf** is the primary button. After click, toast: "Opened in Overleaf in a new tab." Copy LaTeX and Download .tex sit in an "Export" menu.
- **CV readability:** the sheet is never drawn narrower than 612 px (9 pt text at 9 px). Where the column is narrower, it scrolls sideways inside its frame, with a note saying so. The sheet matches the pdflatex output: black text, the name in small caps, section headings bold upright, no app colors.

### 5.5 Job detail (`/jobs/[id]`)
Opened from "Read the full post" in the job sheet. The title and company, then the sheet's actions (Tailor my CV, Open posting, Save, Dismiss) beside them. From 1280 px (the sidebar takes 256 of them) the full description (sanitized HTML, typographically styled, its headings demoted to h3) fills the left column, and a 380 px right column holds the facts (Match, Where with the evidence quote, Pay with the original currency when it was converted, Posted, Source with "Also on" links), Why it fits, You're missing and History (found, opened, saved or moved, each tailored CV with its score and link, closed). On phones: facts, fit, the post, history. A closed or dismissed job shows a calm Alert saying so; a dismissed one has "Show on Today" to put it back (as seen). A job that is not his, or was deleted by housekeeping, shows the signed-in 404.

### 5.6 Tracker
Columns Saved, Applied, Interviewing, Offer, Closed, each with its count. Cards show title, company, date moved, and a link to the tailored CV; Applied cards carry a success "Applied" badge. Drag and drop between columns, with a DropdownMenu "Move to" on every card for keyboard users. Columns are 272 px; when they do not fit, the board scrolls sideways with snap points and a note ("Scroll sideways to see all five columns."). Under 768 px the columns stack.

### 5.7 Companies
Companies are shared by everyone on a deployment, so the owners (`ALLOWED_EMAILS`) change the list and everyone else can only hide a company from their own feed.
Toolbar: a ToggleGroup "With a job board" (default) and "All", each with its count, and a "Find a company" search on the right. Table: company (name, the website's host under it, and flag badges: "Not checked" when muted, warning "Paused after errors", "Board not confirmed", "Staffing agency", "Hidden for you"), job board (the ATS name linking to the board, or "None found"), open roles, last checked ("Today", "3 days ago", "Not yet"), found through ("Starter list", "Remote in Tech list", "Apply link on a job board", "Hacker News", "Added by hand", "Seen on a job board"). Company, open roles and last checked sort. 50 rows at a time with "Show 50 more" and "Showing 50 of 312". On phones the board, roles and last check move under the name. Row actions in a DropdownMenu: "Hide from my feed" (everyone); for owners also "Confirm job board", "Check again" (paused), "Stop checking" or "Start checking", and "Remove" (AlertDialog; refused when someone saved one of its jobs or tailored a CV for one). "Add a company" Dialog (owners): paste a careers page or website, "Find job board", the result ("Found a Greenhouse board with 23 open roles.", whether the company's site links to it, and "Open the board"), an editable company name, then "Track this company". Preview at `/preview/companies` (`?state=loading`, `empty`, `error`, `member`).

### 5.8 Profile
One section per part, no frames: basics, experience, projects, education, skills, certifications. Entries are separated by space, not lines; role titles and the headline are full-contrast text, dates and badges are muted. Every item shows small source badges (CV, LinkedIn, GitHub, portfolio, added by you); a bullet shows its own badges only when they differ from its item's. Editing uses Field components with react-hook-form and zod. Bullets reorder by drag or with Move up / Move down. Removing anything shows an Undo toast. Version history in a Sheet with restore. Conflicts Alert at the top until resolved.

### 5.9 Settings
Sections with forms, no frames: Account (the signed-in email and a "Sign out" outline button), Your Gemini key (three numbered steps to get one, a password field, "Save key", which checks the key with Google first; once saved, "Key ending in 1234, added 5 December 2026" with Replace and Remove; the free-tier privacy note under it), Search preferences, CV defaults, AI provider (with the privacy note in a calm Alert: "On Gemini's free tier, Google can use what you send to improve its products. Use a paid key or another provider if you would rather it did not."), Sources (Switch per tier, keys shown as set or not set, never the key), Theme (System, Light, Dark), owners only: Storage (the database size against the free 1 GB) and Daily search (two Tables in bordered frames: the last 14 runs, each with its start in his time zone, "Scheduled" or "Run now" and how long it took under it, a result Badge ("Finished" success, "Some sources failed" warning, "Failed" destructive, "Running" outline), postings fetched, kept and new, and errors in the destructive color when there are any; then each source over those runs, with the postings it returned last time, its new jobs and errors, and under its name its newest error, "Failed in 2 of 14 runs, last on 5 Dec, 6:30 AM at Acme: ...". Counts a run did not record read "Unknown". On phones only the start, new and errors stay as columns, and the result Badge moves under the start), Your data ("Download my data", an outline button that downloads one JSON file, with a line saying what is in it and what is left out), Delete account (a destructive button and an AlertDialog that lists what is deleted). Controls: Switch, Select, RadioGroup.

### 5.10 Public pages (landing, demo, privacy)
No app shell: a plain top bar with "OurJob" set as text (no logo tile), Demo, Privacy and an outline "Sign in" ("Open the app" when signed in), and a short footer. No cards per section, no icon tiles, no feature grids: sections are an h2 and a paragraph, separated by space.
- **Landing** (`/`, signed-out only): one h1 ("Tailored CVs and fresh remote jobs, every morning."), one paragraph, "Try the demo" (the one primary button) and "Sign in with Google" (outline). Four short sections in plain words, and beside them on desktop the real ScoreCard of one saved example with a caption that says the engineer is fictional.
- **Demo** (`/demo`): the Tailor screen's own components with the title "Demo". Above the job post: "Open an example" with one outline button per saved example, and the live runs left today. The button reads "Tailor Nadia's CV". The result screen is the normal tailored CV screen with a calm Alert at the top: "Nadia Chowdhury is not a real person" and a Sign in action. Where live runs are not offered (region, limit, off), an Alert says why and the button is disabled.
- **Privacy** (`/privacy`): a long-form page, h2 per topic.

## 6. Components

shadcn/ui components, added with the official CLI (`pnpm dlx shadcn@latest add <name>`) into `src/components/ui`:

Sidebar, Breadcrumb, DropdownMenu, Avatar, Separator, Tooltip, Sheet, Button, Badge, Table, Tabs, ToggleGroup, Toggle, Card, Progress, Textarea, Skeleton, Alert, Sonner, Command, Dialog, AlertDialog, ScrollArea, Resizable, Collapsible, Kbd, Input, InputGroup, Label, Select, Switch, RadioGroup, Field, Empty, Spinner, HoverCard, Popover.

Local changes to the CLI output, kept small and commented:
- Badge: `success`, `warning`, `info` variants, and `destructive` on `--destructive-soft`.
- Alert: a `warning` variant.
- `src/hooks/use-mobile.ts`: reads the media query through `useSyncExternalStore` (the stock hook sets state in an effect, which our lint rules forbid).
- CommandDialog: its hidden title and description sit inside `DialogContent` (outside it they stayed in every page, outside any landmark).
- ScrollArea: an optional `viewportLabel` makes the viewport a focusable, named region, for text with nothing focusable inside, so keys can scroll it.
- TabsTrigger: inactive tabs use `text-muted-foreground` instead of 60 % of the ink, which fell under 4.5:1.

App components built from them: app shell and account menu (`src/components/shell`), jobs table, job sheet and match badge (`src/components/jobs`), score card, LaTeX view, changes list and highlighted job post (`src/components/tailor`), CV sheet and preview (`src/components/cv`), page header and page states.

Forms: shadcn's `form` registry item is now empty; the current docs build forms from `Field`, `FieldLabel`, `FieldError` and friends with react-hook-form's `Controller` and a zod resolver. Use that.

Icons: lucide-react only, at the component defaults (16 px in buttons and menus).

## 7. States checklist (every screen)

- Loading: skeletons that match the final layout. No layout shift when data arrives. A page's first load arrives whole, with no route skeleton; a click in the rail or bottom bar shows the page skeleton until the next page arrives.
- Empty: one sentence on what is happening plus the next action.
- Error: what happened and what to do, with a retry. Errors do not apologize. Example: "Gemini's rate limit was reached. Your CV will finish tailoring in about a minute, or you can try again now."
- Partial: show what loaded and label what did not ("Not listed", "Not scored yet").
- Offline: keep showing cached feed with a quiet banner.

## 8. Accessibility

- WCAG 2.2 AA. Visible focus: shadcn's focus ring in `--ring`, which is the petrol info color.
- Full keyboard paths for every action, including drag and drop alternatives.
- Live regions for tailoring progress and toasts.
- Highlights in the job post are `<mark>` elements with accessible labels ("matched keyword", "missing keyword").
- Touch targets at least 44 px on mobile for primary actions; nothing tappable under 24 px.
- Sortable table headers set `aria-sort`.

## 9. Writing

- Write for Pratik, in plain words. Name things by what they do for him ("Tailor my CV", "Open in Overleaf", "Run search now"), not by system internals ("Trigger pipeline").
- Sentence case. Active voice. No em dashes. No filler.
- Buttons say exactly what happens, and the result uses the same verb: "Save" leads to "Saved", "Dismiss" leads to "Dismissed. Undo".
- No arrows appended to button or link text.
- Numbers: "2 days ago", "$95k to $130k" in a "Pay per year" column, "approx. $64k".
- Plain labels: "88, Strong match", "You're missing", "Where", "Pay", "Source", "Why it fits".
- Never say "AI-powered" or "magic" in the UI.

## 10. Quality bar

The goal is a clean, familiar app that looks like it was made with care, and like OurJob rather than a template. A screen is not done until it passes all of this.

### 10.1 Use the system
- shadcn/ui components with the theme in section 3. Change the theme tokens before changing a component; do not hand-build what a shadcn component already does.
- Schibsted Grotesk for text, Newsreader for headings, Lucide icons. Geist Mono only for code. No second icon set.
- Warm neutrals everywhere; petrol only for "act here"; the status colors only for their meanings.

### 10.2 Avoid
- Decoration: gradients, gradient text, glows, glassmorphism, blurred blobs, noise textures, colored accents without a meaning.
- Purple, violet or blue-to-purple "AI" accents. Sparkle, magic wand, robot or brain icons. Emoji in the UI.
- Dashboard stat tiles at the top of pages. Numbers appear only where they help a decision, next to what they describe.
- An icon next to every heading. Icons where they speed up scanning: the sidebar, buttons, menu items, empty states.
- More than one primary button in a view. Everything shown at once when it could open on demand.
- Cramped layouts: small text, tight rows, edge-to-edge content on desktop.
- Marketing copy inside the app ("Supercharge", "unlock", "elevate", "seamless", "effortless", "AI-powered", "magic", "your journey", "Let's get started!", exclamation marks). The app talks like a precise colleague.
- Placeholder text like "Lorem ipsum" or "John Doe" in anything shown to Sam or Pratik. Use realistic fictional data (Nadia Chowdhury).

### 10.3 Style tile
`/design` (dev only; `ENABLE_DESIGN_TILE=1` shows it in a production build) shows the theme in both modes, the status colors and badges, type, every component in use, and the screen states. Update it when components change. The dev-only routes `/preview/today`, `/preview/tailor`, `/preview/tracker` and `/preview/companies` show those screens with fictional data inside the real shell (`?state=` for loading, empty, error, late, paste and working).

### 10.4 Side-by-side check
Put the screenshot next to the official shadcn example of a similar screen (dashboard, tasks table, settings, sidebar). It should be at least as clear and roomy, and it should not be mistaken for it.

## 11. Review loop

For every UI task: build, run, screenshot at 1440 and 390 px in light and dark (add 1024 px for the tailor workspace and tables), check sections 3 to 10 one by one, fix, and only then mark done. Show Sam screenshots before moving on from a new screen. Before the end of each phase, do one pass that removes one unnecessary element per screen.
