import { describe, expect, it } from "vitest";
import { matchesJob, queryWords, searchJobs } from "@/lib/jobs/search";

const job = (id: string, title: string, company: string, fit: number | null = 70) => ({
  id,
  title,
  company,
  where: "Remote, worldwide",
  fit,
});

describe("job search", () => {
  it("matches every word in the title or company, in any order, ignoring case and accents", () => {
    const j = job("1", "Senior Backend Engineer", "Lumen Labs");
    expect(matchesJob(j, queryWords("backend lumen"))).toBe(true);
    expect(matchesJob(j, queryWords("  LUMEN   senior "))).toBe(true);
    expect(matchesJob(j, queryWords("backend frontend"))).toBe(false);
    expect(matchesJob(job("2", "Ingénieur logiciel", "Société Générale"), queryWords("ingenieur societe"))).toBe(true);
    expect(matchesJob(j, queryWords(""))).toBe(true);
  });

  it("keeps the feed's order, caps the list, and returns nothing for an empty search", () => {
    const feed = Array.from({ length: 12 }, (_, i) => job(String(i), `Backend Engineer ${i}`, "Acme"));
    const hits = searchJobs(feed, "backend", 8);
    expect(hits.map((h) => h.id)).toEqual(["0", "1", "2", "3", "4", "5", "6", "7"]);
    expect(Object.keys(hits[0]).sort()).toEqual(["company", "fit", "id", "title", "where"]);
    expect(searchJobs(feed, "   ")).toEqual([]);
  });
});
