import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PoliteClient } from "@/lib/http/polite";
import { hackernews, parseHnPost } from "@/lib/sources/feeds";

/** Hacker News "Who is hiring?" (December 2026) against the real Algolia answers saved on 2026-12-05. */

const read = (name: string) =>
  JSON.parse(readFileSync(`tests/fixtures/sources/hackernews/${name}.json`, "utf8")) as unknown;
const asked: string[] = [];
const http = {
  async getJson(url: string) {
    asked.push(url);
    if (url.includes("/search_by_date")) return read("search-whoishiring");
    if (url.endsWith("/items/50716606")) return read("item-december");
    throw new Error(`unexpected ${url}`);
  },
} as unknown as PoliteClient;

describe("parseHnPost", () => {
  it("splits the first line into company, roles, remote text and links", () => {
    expect(
      parseHnPost(
        'Grist Labs | Software Engineer | Full-time | NYC OR REMOTE | $100k-$120k + equity | <a href="https:&#x2F;&#x2F;getgrist.com" rel="nofollow">https:&#x2F;&#x2F;getgrist.com</a><p>We&#x27;re hiring.',
      ),
    ).toEqual({
      company: "Grist Labs",
      roles: ["Software Engineer"],
      remoteText: ["NYC OR REMOTE"],
      employment: "Full-time",
      urls: ["https://getgrist.com"],
    });
  });

  it("does not count onsite or in-person lines as remote, and drops a funding stage from the name", () => {
    const shepherd = parseHnPost("Shepherd (Series B) | ONSITE | San Francisco, CA<p>Text");
    expect(shepherd).toMatchObject({ company: "Shepherd", remoteText: [] });
    expect(
      parseHnPost("Furnace Direct | Automation Engineer | Fort Myers, FL (mostly in person, some remote)"),
    ).toMatchObject({
      remoteText: [],
    });
  });

  it("drops a YC batch from the name", () => {
    expect(parseHnPost("Mastra YC'25 | Founding Engineer | REMOTE")?.company).toBe("Mastra");
    expect(parseHnPost("Acme (YC W24) | Engineer | REMOTE")?.company).toBe("Acme");
  });

  it("is null for a comment that is not a job post", () => {
    expect(parseHnPost("Is this role still open?<p>Thanks")).toBeNull();
  });
});

describe("Hacker News feed", () => {
  it("reads the latest Who is hiring thread and keeps fresh remote posts", async () => {
    const jobs = await hackernews.fetch({ http, countries: [], now: new Date("2026-12-05T08:00:00Z") });
    expect(asked).toEqual([
      "https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=5",
      "https://hn.algolia.com/api/v1/items/50716606",
    ]);
    const names = jobs.map((j) => j.companyName);
    expect(names).toContain("Tasig");
    expect(names).toContain("Grist Labs");
    expect(names).toContain("Bit Complete");
    expect(names).not.toContain("Shepherd");
    expect(names).not.toContain("Furnace Direct");

    const flywheel = jobs.find((j) => j.companyName === "We The Flywheel")!;
    expect(flywheel).toMatchObject({
      title: "Agentic QA Engineer",
      workplace: "remote",
      employmentType: "contract",
      remoteScope: { kind: "worldwide" },
      attribution: { label: "Hacker News", url: "https://news.ycombinator.com/item?id=50716636" },
      postedAtSource: "source_field",
    });
    // A careers link anywhere in the post is the way to apply, as the company wrote it.
    expect(flywheel.applyUrl).toMatch(/^https:\/\/wetheflywheel\.com\/en\/careers\/agentic-qa-engineer\//);
    expect(jobs.every((j) => /^https:\/\//.test(j.applyUrl))).toBe(true);

    const grist = jobs.find((j) => j.companyName === "Grist Labs")!;
    expect(grist.applyUrl).toBe("https://getgrist.com");
    expect(grist.salary).toMatchObject({ currency: "USD", annualUsdMin: 100000, annualUsdMax: 120000 });

    const bit = jobs.find((j) => j.companyName === "Bit Complete")!;
    expect(bit.remoteScope.countries?.sort()).toEqual(["BR", "CA"]);
  });

  it("keeps nothing once the thread is older than 7 days", async () => {
    expect(await hackernews.fetch({ http, countries: [], now: new Date("2026-12-20T00:00:00Z") })).toEqual([]);
  });
});
