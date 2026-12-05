import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PoliteClient } from "@/lib/http/polite";
import { jsearch, jsearchQueries, type FeedContext } from "@/lib/sources/feeds";

/** JSearch /search-v2 against real responses saved on 2026-12-05 (country=bd and the default, us). */

const raw = (p: string) => JSON.parse(readFileSync(`tests/fixtures/sources/jsearch/${p}`, "utf8"));
const now = new Date("2026-12-05T08:00:00Z");
const keys = { jsearch: { apiKey: "test-key", host: "jsearch.p.rapidapi.com" } };

function fakeHttp() {
  const asked: { url: string; headers: Record<string, string> }[] = [];
  const http = {
    async getJson(url: string, headers: Record<string, string>) {
      asked.push({ url, headers });
      return raw(url.includes("country=bd") ? "search-v2-bd.json" : "search-v2-us.json");
    },
  } as unknown as PoliteClient;
  return { http, asked };
}

const ctx = (over: Partial<FeedContext>): FeedContext => ({ http: fakeHttp().http, countries: [], now, ...over });

describe("JSearch (real responses)", () => {
  it("is off without a key", () => {
    expect(jsearch.enabled?.(ctx({}))).toBe(false);
    expect(jsearch.enabled?.(ctx({ keys }))).toBe(true);
  });

  it("searches each title where the person lives, with the key in headers", async () => {
    const { http, asked } = fakeHttp();
    const jobs = await jsearch.fetch(
      ctx({ http, keys, searches: [{ title: "Software Engineer", country: "BD" }, { title: "Software Engineer" }] }),
    );
    expect(asked.map((a) => a.url)).toEqual([
      "https://jsearch.p.rapidapi.com/search-v2?query=Software+Engineer+remote&date_posted=week&work_from_home=true&country=bd",
      "https://jsearch.p.rapidapi.com/search-v2?query=Software+Engineer+remote&date_posted=week&work_from_home=true",
    ]);
    expect(asked[0].headers).toEqual({ "x-rapidapi-key": "test-key", "x-rapidapi-host": "jsearch.p.rapidapi.com" });
    expect(jobs).toHaveLength(7);
    expect(jobs.every((j) => j.tier === 3 && j.source === "jsearch" && j.workplace === "remote")).toBe(true);
  });

  it("reads place, apply link and credit, and leaves the post date and pay unknown", async () => {
    const jobs = await jsearch.fetch(ctx({ keys, searches: [{ title: "Software Engineer", country: "bd" }] }));
    const canonical = jobs.find((j) => j.companyName === "Canonical")!;
    expect(canonical).toMatchObject({
      locationRaw: "Remote (Dhaka)",
      remoteScope: { kind: "unknown" },
      attribution: { label: "LinkedIn via JSearch" },
      postedAt: undefined,
      salary: undefined,
    });
    expect(canonical.applyUrl).toMatch(/^https:\/\/bd\.linkedin\.com\/jobs\/view\//);
    expect(canonical.descriptionHtml.startsWith("<p>Canonical is a leading provider")).toBe(true);

    const many = jobs.find((j) => j.companyName === "StarTree")!;
    expect(many).toMatchObject({
      locationRaw: "Remote (Bangladesh and 136 other places)",
      remoteScope: { kind: "unknown" },
    });
  });

  it("takes the scope from a title that names it", async () => {
    const jobs = await jsearch.fetch(ctx({ keys, searches: [{ title: "Software Engineer", country: "bd" }] }));
    expect(jobs.find((j) => j.companyName === "Smartsheet")).toMatchObject({
      locationRaw: "Remote Eligible in Bulgaria",
      remoteScope: { kind: "countries", countries: ["BG"] },
    });
  });

  it("does not read Google's Anywhere as worldwide", async () => {
    const jobs = await jsearch.fetch(ctx({ keys, searches: [{ title: "Software Engineer" }] }));
    expect(jobs.find((j) => j.companyName === "Netflix")).toMatchObject({
      locationRaw: "Remote",
      remoteScope: { kind: "unknown" },
    });
  });

  it("makes no request with no searches", async () => {
    const { http, asked } = fakeHttp();
    expect(await jsearch.fetch(ctx({ http, keys, searches: [] }))).toEqual([]);
    expect(asked).toEqual([]);
  });
});

describe("jsearchQueries", () => {
  const searches = ["A", "B", "C", "D", "E", "F", "G"].map((title) => ({ title, country: "bd" }));

  it("keeps every search when they fit, once each", () => {
    expect(
      jsearchQueries([{ title: "A" }, { title: "a " }, { title: "A", country: "bd" }, { title: " " }], now),
    ).toEqual([{ title: "A" }, { title: "A", country: "bd" }]);
  });

  it("takes 5 a day and moves on the next day", () => {
    const today = jsearchQueries(searches, now).map((q) => q.title);
    const tomorrow = jsearchQueries(searches, new Date(now.getTime() + 86_400_000)).map((q) => q.title);
    expect(today).toHaveLength(5);
    expect(new Set(today).size).toBe(5);
    expect(tomorrow).not.toEqual(today);
    expect(new Set([...today, ...tomorrow]).size).toBe(7);
  });
});
