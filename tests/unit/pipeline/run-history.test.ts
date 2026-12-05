import { describe, expect, it } from "vitest";
import type * as schema from "@/lib/db/schema";
import { formatDuration, formatRunStart, sourceName, summarizeRuns } from "@/lib/pipeline/run-history";

type Run = typeof schema.pipelineRuns.$inferSelect;
const run = (id: string, over: Partial<Run> = {}): Run => ({
  id,
  createdAt: new Date("2026-12-05T00:30:00Z"),
  updatedAt: new Date("2026-12-05T00:30:00Z"),
  startedAt: new Date("2026-12-05T00:30:00Z"),
  finishedAt: new Date("2026-12-05T00:33:10Z"),
  trigger: "schedule",
  stats: null,
  errors: [],
  status: "succeeded",
  ...over,
});
const stats = (sources: Record<string, { fetched: number; new: number; errors: number }>, more = {}) => ({
  sources,
  companiesCrawled: 300,
  jobsScored: 10,
  llmCalls: 10,
  ...more,
});

describe("summarizeRuns", () => {
  const rows = [
    run("running", {
      startedAt: new Date("2026-12-05T08:00:00Z"),
      finishedAt: null,
      status: "running",
      trigger: "manual",
    }),
    run("today", {
      status: "partial",
      stats: stats(
        { greenhouse: { fetched: 900, new: 12, errors: 2 }, himalayas: { fetched: 80, new: 3, errors: 0 } },
        { jobsFetched: 980, jobsStored: 40, durationMs: 166_000 },
      ),
      errors: [
        { source: "greenhouse", company: "Acme", message: 'The Careers page (Greenhouse) board "acme" was not found.' },
        { source: "greenhouse", company: "Bolt", message: "Timed out." },
        { source: "fx", message: "Rates did not load." },
      ],
    }),
    run("yesterday", {
      startedAt: new Date("2026-12-04T00:30:00Z"),
      finishedAt: new Date("2026-12-04T00:32:00Z"),
      stats: stats({ greenhouse: { fetched: 880, new: 30, errors: 1 }, jobicy: { fetched: 20, new: 1, errors: 0 } }),
      errors: [{ source: "greenhouse", company: "Acme", message: "Old error." }],
    }),
    run("died", {
      startedAt: new Date("2026-12-03T00:30:00Z"),
      finishedAt: new Date("2026-12-03T00:55:00Z"),
      status: "failed",
      errors: [{ message: "The search stopped without finishing." }],
    }),
  ];

  it("lists each run with its counts, unknown where the run did not say", () => {
    const { runs } = summarizeRuns(rows);
    expect(runs.map((r) => [r.id, r.status, r.durationMs, r.fetched, r.kept, r.newJobs, r.errors])).toEqual([
      ["running", "running", null, null, null, null, 0],
      ["today", "partial", 166_000, 980, 40, 15, 3],
      ["yesterday", "succeeded", 120_000, null, null, 31, 1],
      ["died", "failed", 1_500_000, null, null, null, 1],
    ]);
    expect(runs[0].trigger).toBe("manual");
  });

  it("adds up each source over the runs, with its newest error, most errors first", () => {
    const { sources } = summarizeRuns(rows);
    expect(sources.map((s) => [s.label, s.fetchedLast, s.newJobs, s.errors, s.failedRuns])).toEqual([
      ["Greenhouse", 900, 42, 3, 2],
      ["Exchange rates", null, 0, 1, 1],
      ["The run itself", null, 0, 1, 1],
      ["Himalayas", 80, 3, 0, 0],
      ["Jobicy", 20, 1, 0, 0],
    ]);
    expect(sources[0].lastError).toEqual({
      message: 'The Careers page (Greenhouse) board "acme" was not found.',
      company: "Acme",
      at: "2026-12-05T00:30:00.000Z",
    });
  });
});

describe("formatting", () => {
  it("names sources", () => {
    expect([sourceName("careers-jsonld"), sourceName("remotive"), sourceName("adzuna")]).toEqual([
      "Careers page",
      "Remotive",
      "adzuna",
    ]);
  });

  it.each([
    [48_200, "48 s"],
    [166_000, "2 min 46 s"],
    [120_000, "2 min"],
    [3_780_000, "1 h 3 min"],
  ])("formats %i ms as %s", (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });

  it("formats a start in the owner's time zone", () => {
    expect(formatRunStart("2026-12-05T00:30:00Z", "Asia/Dhaka")).toBe("5 Dec, 6:30 AM");
  });
});
