import type { RunStage } from "@/lib/jobs/types";
import type { RunView } from "./manual-run";

/** The progress line for a search (DESIGN.md 5.2, step 5). Plain copy, no guesses: a count not known yet is left out. */

const n = (x: number) => x.toLocaleString("en-US");
const matches = (x: number) => `${n(x)} new ${x === 1 ? "match" : "matches"}`;

export function runProgressText(run: RunView): string {
  if (run.status === "failed") return run.error ?? "The search stopped without finishing.";
  if (run.status !== "running") {
    if (run.newMatches === null) return "Search done.";
    return run.newMatches ? `Search done: ${matches(run.newMatches)}.` : "Search done. No new matches this time.";
  }
  switch (run.stage) {
    case "queued":
      return "Starting the search. GitHub usually begins within a minute.";
    case "fetching":
      return run.companies
        ? `Checking ${n(run.companies)} companies and the remote job boards.`
        : "Checking companies and the remote job boards.";
    case "storing":
      return run.jobsFetched !== null
        ? `${n(run.jobsFetched)} jobs found. Keeping the recent ones you can work from.`
        : "Keeping the recent jobs you can work from.";
    default:
      return run.jobsKept !== null
        ? `${n(run.jobsKept)} jobs kept, scoring the best ones${run.newMatches ? ` (${matches(run.newMatches)} so far)` : ""}.`
        : "Scoring the best jobs for you.";
  }
}

/** The steps a search goes through, for the step list on the last onboarding screen. */
export const RUN_STEPS = [
  "Start the search on GitHub",
  "Check company boards and job boards",
  "Keep recent jobs you can work from",
  "Score the best ones for you",
] as const;
const STAGE_STEP: Record<RunStage, number> = { queued: 0, fetching: 1, storing: 2, scoring: 3, done: RUN_STEPS.length };

/** The step a run is on, for TaskSteps; a closed run has done them all. */
export const runStep = (run: RunView) => (run.status === "running" ? STAGE_STEP[run.stage] : RUN_STEPS.length);
