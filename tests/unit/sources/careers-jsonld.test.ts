import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FetchPage } from "@/lib/http/pages";
import {
  careersJsonld,
  checkCareersPage,
  fetchCareersPostings,
  jobLinks,
  jobPostingsInHtml,
  postingFromJsonLd,
} from "@/lib/sources/careers-jsonld";
import { normalizePosting } from "@/lib/sources/normalize";

const fixture = (f: string) => readFileSync(`tests/fixtures/sources/careers-jsonld/${f}`, "utf8");
const now = new Date("2026-12-05T12:00:00Z");
const ld = (...objs: unknown[]) =>
  objs.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join("\n");
const posting = (over: Record<string, unknown> = {}) => ({
  "@context": "https://schema.org",
  "@type": "JobPosting",
  title: "Backend Engineer",
  description: "<p>Build APIs.</p>",
  datePosted: "2026-12-01",
  ...over,
});

/** A fake site: each URL to a page body; anything else fails. */
const site =
  (pages: Record<string, string>, calls: string[] = []): FetchPage =>
  async (url) => {
    calls.push(url);
    return url in pages ? { url, body: pages[url] } : null;
  };

describe("reading JobPosting JSON-LD from real pages", () => {
  it("reads a remote job open to two countries (MeteorOps)", () => {
    const [o] = jobPostingsInHtml(fixture("meteorops-job.html"));
    const p = postingFromJsonLd(o, "https://meteorops.com/job/devops-lead", now)!;
    expect(p).toMatchObject({
      sourceJobId: "https://meteorops.com/job/devops-lead",
      title: "DevOps Lead",
      locations: ["Remote, United States", "Remote, Israel"],
      hints: { workplace: "remote", countries: ["United States", "Israel"] },
      employmentType: "full_time",
      postedAt: new Date("2026-12-02T10:59:03.223Z"),
      postedAtSource: "jsonld",
    });
    const job = normalizePosting(p, careersJsonld, {
      ats: "careers-jsonld",
      slug: "https://meteorops.com/careers",
      companyName: "MeteorOps",
    });
    expect(job).toMatchObject({
      source: "careers-jsonld",
      tier: 1,
      workplace: "remote",
      remoteScope: { kind: "countries", countries: ["US", "IL"] },
      postedAtSource: "jsonld",
    });
  });

  it("turns a plain text description into paragraphs and leaves a remote job with only an office address unscoped (Temporal)", () => {
    const url = "https://temporal.io/careers/30600762-62fe-4ffb-9b6e-98f145329ea3";
    const [o] = jobPostingsInHtml(fixture("temporal-job.html"));
    const p = postingFromJsonLd(o, url, now)!;
    expect(p.html.startsWith("<p>Role summary</p><p>We're looking for")).toBe(true);
    expect(p).toMatchObject({ locations: ["San Francisco, California"], hints: { workplace: "remote" } });
    expect(p.hints.countries).toBeUndefined();
    const job = normalizePosting(p, careersJsonld, { ats: "careers-jsonld", slug: url, companyName: "Temporal" });
    // An office address says nothing about where a remote hire may live: the description decides later.
    expect(job.remoteScope).toMatchObject({ kind: "unknown" });
  });

  it("reads every posting a listing page publishes (Yodo1)", () => {
    const all = jobPostingsInHtml(fixture("yodo1-careers.html")).map((o) =>
      postingFromJsonLd(o, "https://www.yodo1.com/en/careers", now),
    );
    expect(all).toHaveLength(12);
    expect(all[1]).toMatchObject({
      title: "Art Manager (Creative Services)",
      url: "https://careers.yodo1.com/jobs/8799614-art-manager-creative-services",
      locations: ["Remote"],
    });
  });

  it("finds the job pages a careers page links to", () => {
    expect(jobLinks(fixture("meteorops-careers.html"), "https://meteorops.com/careers")).toEqual([
      "https://meteorops.com/job/devops-lead",
      "https://meteorops.com/job/senior-devops-engineer",
      "https://meteorops.com/job/senior-devops-engineer-hybrid-israel",
    ]);
  });
});

describe("JobPosting edge cases", () => {
  const page = "https://acme.example/careers";

  it("finds postings in @graph and ItemList, and skips scripts that are not JSON", () => {
    const html =
      ld({ "@graph": [{ "@type": "Organization" }, posting({ title: "A" })] }) +
      ld({ "@type": "ItemList", itemListElement: [{ "@type": "ListItem", item: posting({ title: "B" }) }] }) +
      '<script type="application/ld+json">{ not json</script>' +
      ld([posting({ title: "C", "@type": ["JobPosting"] })]);
    expect(jobPostingsInHtml(html).map((o) => o.title)).toEqual(["A", "B", "C"]);
  });

  it("reads structured pay and leaves odd pay out", () => {
    const pay = (value: unknown) =>
      postingFromJsonLd(posting({ baseSalary: { "@type": "MonetaryAmount", currency: "usd", value } }), page, now)
        ?.salary;
    expect(pay({ "@type": "QuantitativeValue", minValue: 120000, maxValue: "150,000", unitText: "YEAR" })).toEqual({
      min: 120000,
      max: 150000,
      currency: "USD",
      period: "year",
      source: "structured",
    });
    expect(pay({ value: 60, unitText: "HOUR" })).toMatchObject({ min: 60, max: 60, period: "hour" });
    expect(pay({ minValue: 120, maxValue: 150, unitText: "YEAR" })).toBeUndefined();
    expect(pay({ minValue: 100000, unitText: "WEEK" })).toBeUndefined();
  });

  it("drops expired postings, ignores post dates in the future, and decodes entity HTML", () => {
    expect(postingFromJsonLd(posting({ validThrough: "2026-12-01" }), page, now)).toBeNull();
    const p = postingFromJsonLd(
      posting({ datePosted: "2027-03-01", validThrough: "2027-01-01", description: "&lt;p&gt;Hi&lt;/p&gt;" }),
      page,
      now,
    )!;
    expect(p.postedAt).toBeUndefined();
    expect(p.closesAt).toEqual(new Date("2027-01-01"));
    expect(
      normalizePosting(p, careersJsonld, { ats: "careers-jsonld", slug: page, companyName: "Acme" }),
    ).toMatchObject({ descriptionHtml: "<p>Hi</p>", postedAtSource: "unknown" });
  });

  it("uses the office address when a job is not remote", () => {
    const p = postingFromJsonLd(
      posting({ jobLocation: { "@type": "Place", address: { addressLocality: "Berlin", addressCountry: "DE" } } }),
      page,
      now,
    )!;
    expect(p).toMatchObject({ locations: ["Berlin, DE"], hints: {} });
  });
});

describe("fetchCareersPostings", () => {
  const careers = "https://acme.example/careers";
  const jobA = "https://acme.example/careers/backend";
  const jobB = "https://acme.example/careers/frontend";
  const listing = `${ld(posting({ title: "Backend Engineer", url: jobA, description: "Short." }))}
    <a href="/careers/backend">Backend</a> <a href="/careers/frontend">Frontend</a> <a href="/about">About</a>
    <a href="https://other.example/jobs/1">Elsewhere</a>`;

  it("reads the listing, then its job pages, keeping the fuller posting of each job", async () => {
    const calls: string[] = [];
    const { postings, jobPages } = await fetchCareersPostings(
      site(
        {
          [careers]: listing,
          [jobA]: ld(posting({ title: "Backend Engineer", description: "<p>The whole post, much longer.</p>" })),
          [jobB]: ld(posting({ title: "Frontend Engineer" })),
        },
        calls,
      ),
      careers,
      "Acme",
      now,
    );
    expect(calls).toEqual([careers, jobA, jobB]);
    expect(jobPages).toBe(2);
    expect(postings.map((p) => [p.title, p.html])).toEqual([
      ["Backend Engineer", "<p>The whole post, much longer.</p>"],
      ["Frontend Engineer", "<p>Build APIs.</p>"],
    ]);
  });

  it("keeps only the company's own postings", async () => {
    const { postings } = await fetchCareersPostings(
      site({
        [careers]: ld(
          posting({ title: "Ours", hiringOrganization: { "@type": "Organization", name: "Acme Labs Inc." } }),
          posting({ title: "Theirs", url: jobB, hiringOrganization: { name: "Globex" } }),
          posting({
            title: "Ours by domain",
            url: jobA,
            hiringOrganization: { name: "AL Holdings", sameAs: "https://www.acme.example" },
          }),
        ),
      }),
      careers,
      "Acme Labs",
      now,
    );
    expect(postings.map((p) => p.title)).toEqual(["Ours", "Ours by domain"]);
  });

  it("stops after three job pages fail in a row, and fails when the careers page cannot be read", async () => {
    const links = Array.from({ length: 6 }, (_, i) => `<a href="/jobs/${i}">${i}</a>`).join("");
    const calls: string[] = [];
    await fetchCareersPostings(site({ [careers]: links }, calls), careers, "Acme", now);
    expect(calls).toHaveLength(4);
    await expect(fetchCareersPostings(site({}), careers, "Acme", now)).rejects.toThrow("could not be read");
  });

  it("reads at most the given number of job pages", async () => {
    const links = Array.from({ length: 9 }, (_, i) => `<a href="/jobs/${i}">${i}</a>`).join("");
    const pages = Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [`https://acme.example/jobs/${i}`, ld(posting({ title: `Job ${i}` }))]),
    );
    const { postings } = await fetchCareersPostings(site({ [careers]: links, ...pages }), careers, "Acme", now, 5);
    expect(postings).toHaveLength(5);
  });
});

describe("checkCareersPage", () => {
  it("counts job pages when the postings are on them, after checking one", async () => {
    const calls: string[] = [];
    const page = { url: "https://meteorops.com/careers", body: fixture("meteorops-careers.html") };
    const found = await checkCareersPage(
      site({ "https://meteorops.com/job/devops-lead": fixture("meteorops-job.html") }, calls),
      page,
      "MeteorOps",
      now,
    );
    expect(found?.openRoles).toBe(3);
    expect(calls).toEqual(["https://meteorops.com/job/devops-lead"]);
  });

  it("is null for a page whose links publish no postings", async () => {
    const body = '<a href="/careers/one">One</a><a href="/careers/two">Two</a><a href="/careers/three">Three</a>';
    const calls: string[] = [];
    expect(await checkCareersPage(site({}, calls), { url: "https://acme.example/careers", body }, "Acme", now)).toBe(
      null,
    );
    expect(calls).toHaveLength(2);
  });
});
