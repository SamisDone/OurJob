import { and, count, desc, eq, gte, isNull, lt } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { USER_AGENT } from "@/lib/http/user-agent";
import type { PipelineStats, RunStage } from "@/lib/jobs/types";
import type { Db } from "@/lib/profile/store";

/**
 * "Run search now": the app makes the run's log row, asks GitHub to start the
 * daily workflow with that row's id (docs/ARCHITECTURE.md section 8), and
 * reads the row as the run fills it in. GitHub's answer was checked against
 * a real request: tests/fixtures/actions/.
 */

/** The workflow stops at 20 minutes; a run still open after this has died. */
export const RUN_STALE_MS = 25 * 60_000;
/** Every run asks each company's board again, so runs are spaced (golden rule 6). */
export const RUN_COOLDOWN_MS = 30 * 60_000;
export const WORKFLOW_FILE = "daily-jobs.yml";
const GITHUB_API_VERSION = "2026-03-10";

export type DispatchConfig = { token: string; repo: string };

/** Null when the button should not be shown: no token, or no repo in owner/name form. */
export function dispatchConfig(env: Record<string, string | undefined> = process.env): DispatchConfig | null {
  const token = env.GITHUB_DISPATCH_TOKEN?.trim();
  const repo = env.GITHUB_REPO?.trim();
  if (!token || !repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return null;
  return { token, repo };
}

export type RunView = {
  id: string;
  status: "running" | "succeeded" | "partial" | "failed";
  stage: RunStage;
  trigger: "schedule" | "manual";
  startedAt: string;
  finishedAt: string | null;
  companies: number;
  jobsFetched: number | null;
  jobsKept: number | null;
  jobsScored: number;
  /** His matches added since the run started; null before they are written. */
  newMatches: number | null;
  actionsUrl: string | null;
  error: string | null;
};

export class RunStartError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** For the cooldown: when a run may start again. */
    public readonly retryAt?: Date,
  ) {
    super(message);
  }
}

const STOPPED = "The search stopped without finishing.";

/** The newest run, for one user's progress line. A run that died is closed as failed first. */
export async function latestRun(db: Db, userId: string, now: Date): Promise<RunView | null> {
  await db
    .update(schema.pipelineRuns)
    .set({ status: "failed", finishedAt: now, errors: [{ message: STOPPED }] })
    .where(
      and(
        isNull(schema.pipelineRuns.finishedAt),
        lt(schema.pipelineRuns.startedAt, new Date(now.getTime() - RUN_STALE_MS)),
      ),
    );
  const [row] = await db.select().from(schema.pipelineRuns).orderBy(desc(schema.pipelineRuns.startedAt)).limit(1);
  if (!row) return null;
  const s: Partial<PipelineStats> = row.stats ?? {};
  const stage: RunStage = row.finishedAt ? "done" : (s.stage ?? "fetching");
  // Matches are written just before scoring, so a count before then would read 0 for the wrong reason.
  let newMatches: number | null = null;
  if (stage === "scoring" || (stage === "done" && row.status !== "failed")) {
    const [c] = await db
      .select({ n: count() })
      .from(schema.jobMatches)
      .where(and(eq(schema.jobMatches.userId, userId), gte(schema.jobMatches.createdAt, row.startedAt)));
    newMatches = c?.n ?? 0;
  }
  return {
    id: row.id,
    status: row.finishedAt ? row.status : "running",
    stage,
    trigger: row.trigger,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    companies: s.companiesCrawled || s.companiesPlanned || 0,
    jobsFetched: s.jobsFetched ?? null,
    jobsKept: s.jobsStored ?? null,
    jobsScored: s.jobsScored ?? 0,
    newMatches,
    actionsUrl: s.actionsUrl ?? null,
    error: row.status === "failed" ? (row.errors[0]?.message ?? STOPPED) : null,
  };
}

/**
 * Starts a run: one at a time, and not within 30 minutes of the last good one.
 * Makes the log row first, so the progress line has something to read while
 * GitHub starts the workflow (usually under a minute).
 */
export async function startManualRun(
  db: Db,
  userId: string,
  cfg: DispatchConfig,
  now: Date,
  fetchImpl: typeof fetch = fetch,
): Promise<RunView> {
  const last = await latestRun(db, userId, now);
  if (last?.status === "running") throw new RunStartError(409, "A search is already running.");
  if (last && last.status !== "failed") {
    const retryAt = new Date(Date.parse(last.startedAt) + RUN_COOLDOWN_MS);
    if (retryAt > now) throw new RunStartError(429, "A search ran in the last 30 minutes.", retryAt);
  }

  const queued: PipelineStats = { sources: {}, companiesCrawled: 0, jobsScored: 0, llmCalls: 0, stage: "queued" };
  const [row] = await db
    .insert(schema.pipelineRuns)
    .values({ trigger: "manual", startedAt: now, stats: queued })
    .returning();
  // Two presses at once: the first row wins, the other is taken back.
  const open = await db
    .select({ id: schema.pipelineRuns.id })
    .from(schema.pipelineRuns)
    .where(isNull(schema.pipelineRuns.finishedAt))
    .orderBy(schema.pipelineRuns.startedAt, schema.pipelineRuns.id);
  if (open[0]?.id !== row.id) {
    await db.delete(schema.pipelineRuns).where(eq(schema.pipelineRuns.id, row.id));
    throw new RunStartError(409, "A search is already running.");
  }

  const answer = await dispatch(cfg, row.id, fetchImpl);
  if ("error" in answer) {
    await db
      .update(schema.pipelineRuns)
      .set({ status: "failed", finishedAt: now, errors: [{ source: "github", message: answer.error }] })
      .where(eq(schema.pipelineRuns.id, row.id));
    throw new RunStartError(502, answer.error);
  }
  if (answer.htmlUrl)
    await db
      .update(schema.pipelineRuns)
      .set({ stats: { ...queued, actionsUrl: answer.htmlUrl } })
      .where(and(eq(schema.pipelineRuns.id, row.id), isNull(schema.pipelineRuns.finishedAt)));
  return (await latestRun(db, userId, now))!;
}

/** POST .../actions/workflows/daily-jobs.yml/dispatches; GitHub answers 200 with the run's id and page. */
export async function dispatch(
  cfg: DispatchConfig,
  runId: string,
  fetchImpl: typeof fetch,
): Promise<{ htmlUrl: string | null } | { error: string }> {
  let res: Response;
  try {
    res = await fetchImpl(`https://api.github.com/repos/${cfg.repo}/actions/workflows/${WORKFLOW_FILE}/dispatches`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${cfg.token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": GITHUB_API_VERSION,
        "content-type": "application/json",
        "user-agent": USER_AGENT,
      },
      body: JSON.stringify({ ref: "main", inputs: { run_id: runId } }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { error: "GitHub did not answer. Try again in a minute." };
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.ok) {
    const url = typeof body?.html_url === "string" ? body.html_url : "";
    return { htmlUrl: url.startsWith("https://github.com/") ? url : null };
  }
  const said = typeof body?.message === "string" ? body.message : "";
  if (res.status === 401 || res.status === 403)
    return { error: "GitHub refused the token. GITHUB_DISPATCH_TOKEN needs Actions read and write on this repo." };
  if (res.status === 404) return { error: "GitHub did not find the daily jobs workflow. Check GITHUB_REPO." };
  if (res.status === 422 && /unexpected inputs/i.test(said))
    return { error: "The workflow on GitHub is older than this app. Push the latest daily-jobs.yml to main." };
  return { error: `GitHub did not start the search (${res.status}). Try again in a minute.` };
}
