import { desc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { PipelineStats } from "@/lib/jobs/types";
import type { Db } from "@/lib/profile/store";
import { ATS_NAME } from "@/lib/sources/detect";
import { FEEDS, type FeedId } from "@/lib/sources/feeds";
import type { AtsType } from "@/lib/sources/types";

/**
 * The owners' view of the daily search (Settings, BUILD_PLAN Phase 4): the
 * last runs, and per source what it brought and how it failed across them.
 */

export const RUN_HISTORY_SIZE = 14;

export type RunRow = {
  id: string;
  startedAt: string;
  trigger: "schedule" | "manual";
  status: "running" | "succeeded" | "partial" | "failed";
  durationMs: number | null;
  companies: number | null;
  fetched: number | null;
  kept: number | null;
  /** Jobs new to OurJob in this run, over every source; null for a run that wrote no source counts. */
  newJobs: number | null;
  errors: number;
};

export type SourceHealth = {
  source: string;
  label: string;
  /** Postings it returned in the newest finished run that used it; null when that run did not. */
  fetchedLast: number | null;
  newJobs: number;
  errors: number;
  /** Runs, of those shown, in which it reported at least one error. */
  failedRuns: number;
  lastError: { message: string; company: string | null; at: string } | null;
};

type Run = typeof schema.pipelineRuns.$inferSelect;

/** "Greenhouse", "Himalayas", "Exchange rates", or the raw id of a source no longer run. */
export function sourceName(source: string): string {
  if (source in ATS_NAME) return ATS_NAME[source as AtsType];
  if (source in FEEDS) return FEEDS[source as FeedId].label;
  if (source === "fx") return "Exchange rates";
  return source;
}

/** Runs newest first, as stored, to the two tables. */
export function summarizeRuns(rows: Run[]): { runs: RunRow[]; sources: SourceHealth[] } {
  const runs = rows.map((r): RunRow => {
    const s: Partial<PipelineStats> = r.stats ?? {};
    const sources = Object.values(s.sources ?? {});
    const finished = r.finishedAt ? r.finishedAt.getTime() - r.startedAt.getTime() : null;
    return {
      id: r.id,
      startedAt: r.startedAt.toISOString(),
      trigger: r.trigger,
      status: r.finishedAt ? r.status : "running",
      durationMs: s.durationMs ?? finished,
      companies: s.companiesCrawled ?? null,
      fetched: s.jobsFetched ?? null,
      kept: s.jobsStored ?? null,
      newJobs: r.finishedAt && sources.length ? sources.reduce((n, x) => n + x.new, 0) : null,
      errors: r.errors.length,
    };
  });

  const health = new Map<string, SourceHealth>();
  const of = (source: string) => {
    let h = health.get(source);
    if (!h) {
      h = {
        source,
        label: sourceName(source),
        fetchedLast: null,
        newJobs: 0,
        errors: 0,
        failedRuns: 0,
        lastError: null,
      };
      health.set(source, h);
    }
    return h;
  };
  const counted = new Set<string>();
  for (const r of rows) {
    if (!r.finishedAt) continue;
    for (const [source, c] of Object.entries(r.stats?.sources ?? {})) {
      const h = of(source);
      // Rows come newest first, so the first finished run that used a source is its last run.
      if (!counted.has(source)) {
        h.fetchedLast = c.fetched;
        counted.add(source);
      }
      h.newJobs += c.new;
    }
    const failed = new Set<string>();
    for (const e of r.errors) {
      const h = of(e.source ?? "run");
      if (e.source === undefined) h.label = "The run itself";
      h.errors++;
      failed.add(h.source);
      h.lastError ??= { message: e.message, company: e.company ?? null, at: r.startedAt.toISOString() };
    }
    for (const s of failed) of(s).failedRuns++;
  }
  const sources = [...health.values()].sort((a, b) => b.errors - a.errors || a.label.localeCompare(b.label));
  return { runs, sources };
}

export async function runHistory(db: Db, limit = RUN_HISTORY_SIZE) {
  const rows = await db.select().from(schema.pipelineRuns).orderBy(desc(schema.pipelineRuns.startedAt)).limit(limit);
  return summarizeRuns(rows);
}

/** "48 s", "2 min 46 s", "1 h 3 min". */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`;
}

/** "5 Dec, 6:32 AM" in the owner's time zone. */
export function formatRunStart(iso: string, timeZone: string): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(d);
  const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(d);
  return `${day}, ${clock}`;
}
