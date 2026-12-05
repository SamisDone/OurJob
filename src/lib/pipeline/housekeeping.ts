import { and, isNotNull, lt, lte, notExists, sql } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/profile/store";

const DAY_MS = 86_400_000;

/** Closed jobs first seen longer ago than this are deleted (BUILD_PLAN Phase 3, Neon's 1 GB free limit). */
export const KEEP_JOBS_DAYS = 90;
/** Model answers older than this are deleted; a repeat of the same call is asked again. */
export const KEEP_CACHE_DAYS = 60;
/** Neon's free plan: 1 GB per project; past it every write fails, deletes included (neon.com/pricing, 2026-12-05). */
export const STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024;
/** Settings warns the owner above this size, while housekeeping can still free space. */
export const STORAGE_WARN_BYTES = 800 * 1024 * 1024;

/** Tracker columns: a job on anyone's board is kept, even after the post closes. */
const TRACKED = ["saved", "applied", "interviewing", "offer", "closed"] as const;

/**
 * Runs at the end of the daily pipeline. Deletes jobs that are closed (a close
 * date in the past) and were first seen over 90 days ago, unless someone tracks
 * the job or tailored a CV from it; their other matches go with them. Open jobs
 * are never deleted, dismissed or not: the next run would store them again as
 * new and bring a dismissed job back. Also deletes model answers older than
 * 60 days. Raw source responses are not stored at all (only normalized
 * columns), and the HTTP cache lives in memory for one run, so there is
 * nothing else to trim.
 */
export async function housekeep(db: Db, now: Date): Promise<{ jobsDeleted: number; cacheRowsDeleted: number }> {
  const seenBefore = new Date(now.getTime() - KEEP_JOBS_DAYS * DAY_MS);
  const jobs = await db
    .delete(schema.jobs)
    .where(
      and(
        isNotNull(schema.jobs.closedAt),
        lte(schema.jobs.closedAt, now),
        lt(schema.jobs.firstSeenAt, seenBefore),
        notExists(
          db
            .select({ one: sql`1` })
            .from(schema.tailorings)
            .where(sql`${schema.tailorings.jobId} = ${schema.jobs.id}`),
        ),
        notExists(
          db
            .select({ one: sql`1` })
            .from(schema.jobMatches)
            .where(
              and(
                sql`${schema.jobMatches.jobId} = ${schema.jobs.id}`,
                sql`${schema.jobMatches.status} in (${sql.join(
                  TRACKED.map((s) => sql`${s}`),
                  sql`, `,
                )})`,
              ),
            ),
        ),
      ),
    )
    .returning({ id: schema.jobs.id });

  const cache = await db
    .delete(schema.llmCache)
    .where(lt(schema.llmCache.createdAt, new Date(now.getTime() - KEEP_CACHE_DAYS * DAY_MS)))
    .returning({ id: schema.llmCache.id });

  return { jobsDeleted: jobs.length, cacheRowsDeleted: cache.length };
}

/** The database's size in bytes as Postgres counts it: close to, not exactly, the data size Neon bills and caps. */
export async function databaseSize(db: Db): Promise<number> {
  const result = await db.execute<{ bytes: string | number }>(
    sql`select pg_database_size(current_database()) as bytes`,
  );
  const rows = Array.isArray(result) ? result : (result as { rows: { bytes: string | number }[] }).rows;
  return Number(rows[0]?.bytes ?? 0);
}

/** "42 MB", "812 MB", "1 GB", "1.2 GB": whole megabytes below a gigabyte, at most one decimal above. */
export function formatStorage(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${Math.max(1, Math.round(mb))} MB`;
  return `${(mb / 1024).toFixed(1).replace(/\.0$/, "")} GB`;
}
