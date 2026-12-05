import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PoliteClient } from "@/lib/http/polite";
import { ADAPTERS, recruiteeSalary, remotePhraseInTitle } from "@/lib/sources/boards";
import { normalizePosting } from "@/lib/sources/normalize";
import type { AtsType } from "@/lib/sources/types";

/** Workable, SmartRecruiters and Recruitee against real responses saved on 2026-12-05. */

const fixture = (ats: AtsType, name: string) =>
  JSON.parse(readFileSync(`tests/fixtures/sources/${ats}/${name}.json`, "utf8")) as unknown;
const normalize =
  (ats: AtsType, slug: string, company: string) => (p: ReturnType<(typeof ADAPTERS)[AtsType]["parse"]>[number]) =>
    normalizePosting(p, ADAPTERS[ats], { ats, slug, companyName: company });

describe("Workable (real response, huggingface)", () => {
  const jobs = ADAPTERS.workable
    .parse(fixture("workable", "huggingface"))
    .map(normalize("workable", "huggingface", "Hugging Face"));

  it("reads the post date, links and the description", () => {
    expect(jobs).toHaveLength(2);
    const j = jobs[0];
    expect(j.title).toBe("Open-Source Machine Learning Engineer - EMEA Remote");
    expect(j.postedAt?.toISOString()).toBe("2026-05-29T00:00:00.000Z");
    expect(j.applyUrl).toBe("https://apply.workable.com/j/81B46579FE/apply");
    expect(j.canonicalUrl).toContain("apply.workable.com/j/81B46579FE");
    expect(j.employmentType).toBe("full_time");
    expect(j.descriptionText).toMatch(/Hugging Face/);
  });

  it("takes a remote job's scope from its title, not from the office it belongs to", () => {
    expect(jobs[0]).toMatchObject({ workplace: "remote", locationRaw: "EMEA Remote" });
    expect(jobs[0].remoteScope.regions).toEqual(["EMEA"]);
    expect(jobs[0].remoteScope.countries ?? []).not.toContain("FR");
  });

  it("finds the remote part of a title", () => {
    expect(remotePhraseInTitle("Machine Learning Engineer - EMEA Remote")).toBe("EMEA Remote");
    expect(remotePhraseInTitle("Backend Engineer (Remote, Europe)")).toBe("Remote, Europe");
    expect(remotePhraseInTitle("【Remote/WFH】Software Engineer")).toBeUndefined();
    expect(remotePhraseInTitle("Engineer [Remote - LATAM]")).toBe("Remote - LATAM");
    expect(remotePhraseInTitle("Senior Engineer | US Remote")).toBe("US Remote");
    expect(remotePhraseInTitle("Remote Engineer")).toBeUndefined();
    expect(remotePhraseInTitle("Backend Engineer")).toBeUndefined();
  });
});

describe("SmartRecruiters (real responses, SmartRecruiters)", () => {
  const list = fixture("smartrecruiters", "smartrecruiters-list") as { content: { id: string }[] };
  const detail = fixture("smartrecruiters", "smartrecruiters-posting") as { id: string };
  const calls: string[] = [];
  const http = {
    async getJson(url: string) {
      calls.push(url);
      if (url.includes("/postings?")) return list;
      if (url.endsWith(`/postings/${detail.id}`)) return detail;
      throw new Error(`unexpected ${url}`);
    },
  } as unknown as PoliteClient;

  it("fetches descriptions only for fresh postings that are not office-only", async () => {
    calls.length = 0;
    const postings = await ADAPTERS.smartrecruiters.fetchPostings!(
      http,
      "SmartRecruiters",
      new Date("2026-12-05T08:00:00Z"),
    );
    expect(postings).toHaveLength(2);
    // The second posting was released on 2026-10-28, too old to fetch.
    expect(calls).toEqual([
      "https://api.smartrecruiters.com/v1/companies/SmartRecruiters/postings?limit=100&offset=0",
      `https://api.smartrecruiters.com/v1/companies/SmartRecruiters/postings/${detail.id}`,
    ]);
    const [fresh, old] = postings.map(normalize("smartrecruiters", "SmartRecruiters", "SmartRecruiters"));
    expect(fresh).toMatchObject({
      title: "Senior Engineering Operations Specialist (Delivery Coaching)",
      workplace: "remote",
      employmentType: "full_time",
      remoteScope: { countries: ["PL"] },
    });
    expect(fresh.postedAt?.toISOString()).toBe("2026-12-02T13:23:09.172Z");
    expect(fresh.applyUrl).toMatch(/^https:\/\/jobs\.smartrecruiters\.com\/smartrecruiters\/744000164793960/);
    expect(fresh.descriptionText.length).toBeGreaterThan(300);
    // The company boilerplate is left out of the description.
    expect(fresh.descriptionText).not.toMatch(/Recruiting AI Company that transforms hiring/);
    expect(old.descriptionText).toBe("");
    expect(old.applyUrl).toBe(`https://jobs.smartrecruiters.com/SmartRecruiters/${list.content[1].id}`);
  });

  it("an unknown company has no postings", async () => {
    const empty = {
      async getJson() {
        return fixture("smartrecruiters", "not-found");
      },
    } as unknown as PoliteClient;
    expect(await ADAPTERS.smartrecruiters.fetchPostings!(empty, "nobody", new Date())).toEqual([]);
  });
});

describe("Recruitee (real response, bunq)", () => {
  const jobs = ADAPTERS.recruitee.parse(fixture("recruitee", "bunq")).map(normalize("recruitee", "bunq", "bunq"));

  it("reads the post date, links, workplace and country", () => {
    expect(jobs).toHaveLength(2);
    const remote = jobs.find((j) => j.title === "Reporting Agent (France)")!;
    expect(remote.postedAt?.toISOString()).toBe("2026-11-10T07:45:05.000Z");
    expect(remote.workplace).toBe("remote");
    expect(remote.remoteScope.countries).toEqual(["FR"]);
    expect(remote.applyUrl).toMatch(/\/c\/new$/);
    const office = jobs.find((j) => j.title === "Product Owner - Reporting")!;
    expect(office).toMatchObject({ workplace: "hybrid", locationRaw: "Amsterdam, Noord-Holland, Netherlands" });
    expect(office.employmentType).toBe("full_time");
    expect(office.descriptionText).toMatch(/bunq/);
  });

  it("reads structured pay only when it is complete", () => {
    expect(recruiteeSalary({ min: null, max: null, period: null, currency: null })).toBeUndefined();
    expect(recruiteeSalary({ min: "4000", max: "5500", period: "month", currency: "eur" })).toEqual({
      min: 4000,
      max: 5500,
      currency: "EUR",
      period: "month",
      source: "structured",
    });
    expect(recruiteeSalary({ min: 100000, max: 120000, period: "year", currency: "USD" })).toMatchObject({
      annualUsdMin: 100000,
      annualUsdMax: 120000,
    });
    expect(recruiteeSalary({ min: 30, period: "week", currency: "EUR" })).toBeUndefined();
  });

  it("a not-found body has no postings", () => {
    expect(ADAPTERS.recruitee.parse(fixture("recruitee", "not-found"))).toEqual([]);
  });
});
