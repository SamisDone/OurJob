import { describe, expect, it } from "vitest";
import type { RunView } from "@/lib/pipeline/manual-run";
import { RUN_STEPS, runProgressText, runStep } from "@/lib/pipeline/run-progress";

const base: RunView = {
  id: "r1",
  status: "running",
  stage: "queued",
  trigger: "manual",
  startedAt: "2026-12-05T10:00:00Z",
  finishedAt: null,
  companies: 0,
  jobsFetched: null,
  jobsKept: null,
  jobsScored: 0,
  newMatches: null,
  actionsUrl: null,
  error: null,
};
const at = (over: Partial<RunView>) => ({ ...base, ...over });

describe("runProgressText", () => {
  it("names each stage with the counts known so far", () => {
    expect(runProgressText(base)).toMatch(/^Starting the search/);
    expect(runProgressText(at({ stage: "fetching", companies: 130 }))).toBe(
      "Checking 130 companies and the remote job boards.",
    );
    expect(runProgressText(at({ stage: "storing", jobsFetched: 8153 }))).toBe(
      "8,153 jobs found. Keeping the recent ones you can work from.",
    );
    expect(runProgressText(at({ stage: "scoring", jobsKept: 150, newMatches: 1 }))).toBe(
      "150 jobs kept, scoring the best ones (1 new match so far).",
    );
    expect(runProgressText(at({ stage: "scoring", jobsKept: 150, newMatches: 0 }))).toBe(
      "150 jobs kept, scoring the best ones.",
    );
  });

  it("leaves out a count it does not have rather than guessing", () => {
    expect(runProgressText(at({ stage: "fetching" }))).toBe("Checking companies and the remote job boards.");
    expect(runProgressText(at({ stage: "storing" }))).not.toMatch(/\d/);
  });

  it("says how a closed run ended", () => {
    const done = at({ status: "succeeded", stage: "done", finishedAt: "2026-12-05T10:06:00Z" });
    expect(runProgressText({ ...done, newMatches: 12 })).toBe("Search done: 12 new matches.");
    expect(runProgressText({ ...done, newMatches: 0 })).toBe("Search done. No new matches this time.");
    expect(runProgressText(at({ status: "failed", stage: "done", error: "GitHub did not answer." }))).toBe(
      "GitHub did not answer.",
    );
  });

  it("has no em dashes", () => {
    const all = [base, at({ stage: "fetching", companies: 3 }), at({ stage: "scoring", jobsKept: 2, newMatches: 2 })];
    for (const r of all) expect(runProgressText(r)).not.toMatch(/—/);
  });
});

describe("runStep", () => {
  it("follows the stage, and a closed run has done every step", () => {
    expect(runStep(base)).toBe(0);
    expect(runStep(at({ stage: "scoring" }))).toBe(3);
    expect(runStep(at({ status: "partial", stage: "done" }))).toBe(RUN_STEPS.length);
  });
});
