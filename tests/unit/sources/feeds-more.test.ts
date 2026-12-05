import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PoliteClient } from "@/lib/http/polite";
import { arbeitnow, parseWwrRss, remoteok, weworkremotely } from "@/lib/sources/feeds";

/** Remote OK, Arbeitnow and We Work Remotely against real responses saved on 2026-12-05. */

const raw = (p: string) => readFileSync(`tests/fixtures/sources/${p}`, "utf8");
const now = new Date("2026-12-05T08:00:00Z");

describe("Remote OK (real response)", () => {
  const asked: string[] = [];
  const http = {
    async getJson(url: string) {
      asked.push(url);
      return JSON.parse(raw("remoteok/api.json"));
    },
  } as unknown as PoliteClient;

  it("skips the legal notice, reads date, place and pay, and credits Remote OK", async () => {
    const jobs = await remoteok.fetch({ http, countries: [], now });
    expect(asked).toEqual(["https://remoteok.com/api"]);
    expect(jobs).toHaveLength(6);
    const alliances = jobs.find((j) => j.title === "Cloud Alliances Director")!;
    expect(alliances).toMatchObject({
      companyName: "Docker",
      workplace: "remote",
      locationRaw: "Remote (US Only)",
      postedAtSource: "source_field",
      attribution: { label: "Remote OK" },
    });
    expect(alliances.remoteScope.countries).toEqual(["US"]);
    expect(alliances.salary).toMatchObject({ annualUsdMin: 188300, annualUsdMax: 269000 });
    expect(alliances.applyUrl).toMatch(/^https:\/\/remoteok\.com\/remote-jobs\//);
    expect(alliances.postedAt?.toISOString()).toBe("2026-12-04T06:20:04.000Z");
  });

  it("treats a pay of 0 as not listed and an empty place as unknown", async () => {
    const jobs = await remoteok.fetch({ http, countries: [], now });
    const infra = jobs.find((j) => j.title === "Infrastructure Engineer")!;
    expect(infra.salary).toBeUndefined();
    const consultant = jobs.find((j) => j.title.startsWith("Technical Consultant Business Central"))!;
    expect(consultant).toMatchObject({ locationRaw: "Remote", remoteScope: { kind: "unknown" } });
  });

  it("drops jobs older than 7 days", async () => {
    expect(await remoteok.fetch({ http, countries: [], now: new Date("2026-12-20T00:00:00Z") })).toEqual([]);
  });
});

describe("Arbeitnow (real response)", () => {
  const asked: string[] = [];
  const http = {
    async getJson(url: string) {
      asked.push(url);
      const body = JSON.parse(raw("arbeitnow/page-1.json"));
      return url.endsWith("page=1") ? body : { data: [], links: { next: null } };
    },
  } as unknown as PoliteClient;

  it("keeps remote jobs only, with the post date and a link to Arbeitnow", async () => {
    const jobs = await arbeitnow.fetch({ http, countries: [], now });
    expect(jobs.map((j) => j.title)).toEqual([
      "Account Executive, Commercial - East Germany",
      "Senior Solutions Architect",
      "Enterprise Account Executive III - NA",
    ]);
    const gitlab = jobs[1];
    // Arbeitnow writes the name as the company typed it; the company row (matched by normalized name) keeps its own.
    expect(gitlab).toMatchObject({ companyName: "gitlab", workplace: "remote", locationRaw: "Remote" });
    expect(gitlab.postedAt?.getTime()).toBe(1796432121 * 1000);
    expect(gitlab.applyUrl).toMatch(/^https:\/\/www\.arbeitnow\.com\/jobs\//);
    expect(jobs[2].employmentType).toBe("full_time");
    // The first page reached the next page link, so the second page was asked for and was empty.
    expect(asked).toEqual([
      "https://www.arbeitnow.com/api/job-board-api?page=1",
      "https://www.arbeitnow.com/api/job-board-api?page=2",
    ]);
  });

  it("stops paging once a page reaches jobs older than 7 days", async () => {
    asked.length = 0;
    expect(await arbeitnow.fetch({ http, countries: [], now: new Date("2027-01-01T00:00:00Z") })).toEqual([]);
    expect(asked).toHaveLength(1);
  });
});

describe("We Work Remotely (real RSS, back-end programming)", () => {
  const jobs = parseWwrRss(raw("weworkremotely/back-end.xml"), now);

  it("splits company and title, reads date, region, type and expiry, and links to WWR", () => {
    expect(jobs).toHaveLength(4);
    const pin = jobs[0];
    expect(pin).toMatchObject({
      companyName: "Pinterest",
      title: "Sr Software Engineer, EPD Ads",
      employmentType: "full_time",
      workplace: "remote",
      applyUrl: "https://weworkremotely.com/remote-jobs/pinterest-sr-software-engineer-epd-ads",
      sourceJobId: "pinterest-sr-software-engineer-epd-ads",
      attribution: { label: "We Work Remotely" },
    });
    expect(pin.remoteScope.kind).toBe("worldwide");
    expect(pin.postedAt?.toISOString()).toBe("2026-12-04T18:34:01.000Z");
    expect(pin.closesAt?.toISOString()).toBe("2027-01-03T18:34:01.000Z");
    expect(pin.descriptionHtml).not.toMatch(/&lt;|class=/);
    expect(pin.descriptionText).toMatch(/About Pinterest/);
  });

  it("reads every category feed once and keeps a job listed in two of them once", async () => {
    const asked: string[] = [];
    const http = {
      async get(url: string) {
        asked.push(url);
        return { status: 200, headers: new Headers(), text: raw("weworkremotely/back-end.xml") };
      },
    } as unknown as PoliteClient;
    const all = await weworkremotely.fetch({ http, countries: [], now });
    expect(asked).toHaveLength(4);
    expect(all).toHaveLength(4);
  });
});
