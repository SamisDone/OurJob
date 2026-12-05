import { describe, expect, it } from "vitest";
import { detectBoardForSite, probeSlugs, siteDomain, type SiteDeps } from "@/lib/companies/site-detect";
import { robotsAllows } from "@/lib/http/robots";
import { boardsInHtml, detectAtsFromUrl } from "@/lib/sources/detect";
import type { Posting } from "@/lib/sources/types";

const posting = (over: Partial<Posting> = {}): Posting => ({
  sourceJobId: "1",
  title: "Engineer",
  html: "",
  url: "https://jobs.lever.co/x/1",
  applyUrl: "https://jobs.lever.co/x/1/apply",
  locations: [],
  hints: {},
  ...over,
});

/** Pages by URL (a string body, or a redirect target and body) and boards by "ats:slug". */
function fakeDeps(
  pages: Record<string, string | { url: string; body: string }>,
  boards: Record<string, Posting[]> = {},
): SiteDeps & { fetched: string[]; probed: string[] } {
  const fetched: string[] = [];
  const probed: string[] = [];
  return {
    fetched,
    probed,
    async fetchPage(url) {
      fetched.push(url);
      const page = pages[url];
      if (page === undefined) return null;
      return typeof page === "string" ? { url, body: page } : page;
    },
    async probeBoard({ ats, slug }) {
      probed.push(`${ats}:${slug}`);
      return boards[`${ats}:${slug}`] ?? null;
    },
  };
}

describe("detectAtsFromUrl, API URLs", () => {
  it.each([
    ["https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true", { ats: "greenhouse", slug: "acme" }],
    ["https://api.lever.co/v0/postings/acme?mode=json", { ats: "lever", slug: "acme" }],
    ["https://api.ashbyhq.com/posting-api/job-board/acme", { ats: "ashby", slug: "acme" }],
  ])("%s", (url, board) => {
    expect(detectAtsFromUrl(url)).toEqual(board);
  });

  it("skips the EU Lever API, which the adapter does not call", () => {
    expect(detectAtsFromUrl("https://api.eu.lever.co/v0/postings/acme")).toBeNull();
  });
});

describe("boardsInHtml", () => {
  it("finds links, embed scripts and escaped URLs in inline scripts, most mentioned first", () => {
    const html = `
      <a href="https://jobs.lever.co/acme">Jobs</a>
      <a href="https://jobs.lever.co/acme/123">One job</a>
      <script src="//boards.greenhouse.io/embed/job_board/js?for=acme&amp;b=x"></script>
      <script>window.cfg = {"jobs":"https:\\/\\/jobs.ashbyhq.com\\/acme-co"}</script>
      <a href="https://acme.com/careers">Careers</a>`;
    expect(boardsInHtml(html)).toEqual([
      { board: { ats: "lever", slug: "acme" }, count: 2 },
      { board: { ats: "greenhouse", slug: "acme" }, count: 1 },
      { board: { ats: "ashby", slug: "acme-co" }, count: 1 },
    ]);
  });

  it("finds nothing on a page without a board", () => {
    expect(boardsInHtml(`<a href="https://www.linkedin.com/company/acme">LinkedIn</a>`)).toEqual([]);
  });
});

describe("robotsAllows", () => {
  const txt = `
User-agent: *
Disallow: /private
Allow: /private/careers
Disallow: /*.pdf$

User-agent: OurJob
User-agent: OtherBot
Disallow: /jobs
`;
  it("uses our own group when there is one", () => {
    expect(robotsAllows(txt, "/jobs")).toBe(false);
    expect(robotsAllows(txt, "/private")).toBe(true);
  });

  it("uses the * group otherwise, longest rule first, with * and $", () => {
    const star = "User-agent: *\nDisallow: /private\nAllow: /private/careers\nDisallow: /*.pdf$\n";
    expect(robotsAllows(star, "/private/team")).toBe(false);
    expect(robotsAllows(star, "/private/careers")).toBe(true);
    expect(robotsAllows(star, "/files/a.pdf")).toBe(false);
    expect(robotsAllows(star, "/files/a.pdf?x=1")).toBe(true);
    expect(robotsAllows(star, "/careers")).toBe(true);
  });

  it("allows everything for an empty file or an empty Disallow", () => {
    expect(robotsAllows("", "/careers")).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow:\n", "/careers")).toBe(true);
  });
});

describe("siteDomain and probeSlugs", () => {
  it.each([
    ["www.acme.com", "acme.com"],
    ["careers.acme.io", "acme.io"],
    ["www.acme.co.uk", "acme.co.uk"],
  ])("%s to %s", (host, domain) => {
    expect(siteDomain(host)).toBe(domain);
  });

  it("tries the domain, then the name joined and hyphenated", () => {
    expect(probeSlugs("Acme Labs, Inc.", "acmelabs.io")).toEqual(["acmelabs", "acme-labs"]);
    expect(probeSlugs("Café Nova", null)).toEqual(["cafenova", "cafe-nova"]);
  });

  it("skips a domain unlike the name (an acquired company on its buyer's site)", () => {
    expect(probeSlugs("addstructure", "bazaarvoice.com")).toEqual(["addstructure"]);
  });
});

describe("detectBoardForSite", () => {
  it("reads a careers URL on a board without fetching a page", async () => {
    const deps = fakeDeps({}, { "lever:anomali": [] });
    const found = await detectBoardForSite(
      { name: "Anomali", website: "https://www.anomali.com", careersUrl: "https://jobs.lever.co/anomali" },
      deps,
    );
    expect(found).toEqual({
      board: { ats: "lever", slug: "anomali" },
      via: "url",
      verified: true,
      evidence: "https://jobs.lever.co/anomali",
      openRoles: 0,
    });
    expect(deps.fetched).toEqual([]);
    expect(deps.probed).toEqual(["lever:anomali"]);
  });

  it("skips a stale link to a board that no longer answers and keeps looking", async () => {
    const deps = fakeDeps(
      { "https://acme.com/careers": `<a href="https://jobs.ashbyhq.com/acme">Roles</a>` },
      { "ashby:acme": [] },
    );
    const found = await detectBoardForSite(
      { name: "Acme", website: "https://acme.com", careersUrl: "https://jobs.lever.co/acme" },
      deps,
    );
    expect(found).toMatchObject({ board: { ats: "ashby", slug: "acme" }, via: "page" });
  });

  it("finds the board the careers page links to, after robots.txt", async () => {
    const deps = fakeDeps(
      {
        "https://acme.com/robots.txt": "User-agent: *\nDisallow: /admin\n",
        "https://acme.com/careers/": `<a href="https://jobs.ashbyhq.com/acme">Open roles</a>`,
      },
      { "ashby:acme": [posting()] },
    );
    const found = await detectBoardForSite(
      { name: "Acme", website: "https://acme.com", careersUrl: "https://acme.com/careers/" },
      deps,
    );
    expect(found).toMatchObject({ board: { ats: "ashby", slug: "acme" }, via: "page", verified: true });
    expect(deps.fetched).toEqual(["https://acme.com/robots.txt", "https://acme.com/careers/"]);
  });

  it("follows a /careers redirect onto a board", async () => {
    const deps = fakeDeps(
      {
        "https://acme.com/": "<h1>Acme</h1>",
        "https://acme.com/careers": { url: "https://acme.recruitee.com/", body: "" },
      },
      { "recruitee:acme": [] },
    );
    const found = await detectBoardForSite({ name: "Acme", website: "https://acme.com" }, deps);
    expect(found).toMatchObject({ board: { ats: "recruitee", slug: "acme" }, via: "page", verified: true });
  });

  it("does not fetch a page robots.txt forbids", async () => {
    const deps = fakeDeps({
      "https://acme.com/robots.txt": "User-agent: *\nDisallow: /\n",
      "https://acme.com/": `<a href="https://jobs.lever.co/acme">Jobs</a>`,
    });
    await detectBoardForSite({ name: "Acme", website: "https://acme.com" }, deps);
    expect(deps.fetched).toEqual(["https://acme.com/robots.txt"]);
  });

  it("marks a lone board under another name unconfirmed", async () => {
    const deps = fakeDeps(
      { "https://acme.com/": `<a href="https://jobs.lever.co/bigco">Jobs</a>` },
      { "lever:bigco": [] },
    );
    const found = await detectBoardForSite({ name: "Acme", website: "https://acme.com" }, deps);
    expect(found).toMatchObject({ board: { ats: "lever", slug: "bigco" }, verified: false });
  });

  it("probes at most 6 boards and confirms one whose postings link to the company's domain", async () => {
    const deps = fakeDeps(
      {},
      { "ashby:acme-labs": [posting({ html: "<p>Apply at https://acmelabs.io/careers</p>" })] },
    );
    const found = await detectBoardForSite({ name: "Acme Labs", website: "https://www.acmelabs.io" }, deps);
    expect(deps.probed).toEqual([
      "greenhouse:acmelabs",
      "lever:acmelabs",
      "ashby:acmelabs",
      "greenhouse:acme-labs",
      "lever:acme-labs",
      "ashby:acme-labs",
    ]);
    expect(found).toMatchObject({ board: { ats: "ashby", slug: "acme-labs" }, via: "probe", verified: true });
  });

  it("returns an unconfirmed probe hit when no posting names the domain", async () => {
    const deps = fakeDeps({}, { "greenhouse:acme": [posting()] });
    const found = await detectBoardForSite({ name: "Acme", website: "https://acme.com" }, deps);
    expect(found).toMatchObject({ board: { ats: "greenhouse", slug: "acme" }, verified: false });
  });

  it("is null when nothing names a board", async () => {
    expect(await detectBoardForSite({ name: "Acme", website: "https://acme.com" }, fakeDeps({}))).toBeNull();
  });
});

describe("detectBoardForSite, careers pages with JobPosting data", () => {
  const careers = '<a href="/careers/backend">Backend engineer</a><a href="/careers/design">Designer</a>';

  it("reads the careers page as the board when no ATS board is found, before an unconfirmed probe", async () => {
    const deps = fakeDeps(
      { "https://quill.example/careers": careers },
      { "greenhouse:quill": [posting({ url: "https://boards.greenhouse.io/quill/1" })] },
    );
    const checked: string[] = [];
    deps.checkCareersPage = async (page, name) => {
      checked.push(`${page.url} ${name}`);
      return page.body.includes("/careers/") ? { openRoles: 2 } : null;
    };
    expect(await detectBoardForSite({ name: "Quill", careersUrl: "https://quill.example/careers" }, deps)).toEqual({
      board: { ats: "careers-jsonld", slug: "https://quill.example/careers" },
      via: "page",
      verified: true,
      evidence: "https://quill.example/careers",
      openRoles: 2,
    });
    expect(checked).toEqual(["https://quill.example/careers Quill"]);
  });

  it("keeps a probed board the company's domain confirms", async () => {
    const deps = fakeDeps(
      { "https://quill.example/careers": careers },
      { "greenhouse:quill": [posting({ html: "Apply at quill.example" })] },
    );
    deps.checkCareersPage = async () => ({ openRoles: 2 });
    expect(
      await detectBoardForSite({ name: "Quill", careersUrl: "https://quill.example/careers" }, deps),
    ).toMatchObject({ board: { ats: "greenhouse", slug: "quill" }, verified: true });
  });
});
