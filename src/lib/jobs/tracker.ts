import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/profile/store";
import { NOTES_MAX, TRACKER_STATUSES, type TrackerCard, type TrackerStatus } from "./tracker-view";

export * from "./tracker-view";

/**
 * The tracker: his saved and applied jobs on five columns. It is the same
 * `job_matches.status` the Today star sets, so a job saved on Today shows up
 * here and moving it on here never needs a second table.
 */

/** Every tracked job, newest move first in each column. */
export async function getBoard(db: Db, userId: string, now: Date): Promise<TrackerCard[]> {
  const rows = await db
    .select({ m: schema.jobMatches, j: schema.jobs, company: schema.companies.name })
    .from(schema.jobMatches)
    .innerJoin(schema.jobs, eq(schema.jobs.id, schema.jobMatches.jobId))
    .innerJoin(schema.companies, eq(schema.companies.id, schema.jobs.companyId))
    .where(and(eq(schema.jobMatches.userId, userId), inArray(schema.jobMatches.status, [...TRACKER_STATUSES])))
    .orderBy(desc(schema.jobMatches.statusChangedAt), desc(schema.jobMatches.updatedAt));
  if (!rows.length) return [];

  const tailored = await db
    .select({ id: schema.tailorings.id, jobId: schema.tailorings.jobId })
    .from(schema.tailorings)
    .where(
      and(
        eq(schema.tailorings.userId, userId),
        isNotNull(schema.tailorings.latex),
        inArray(
          schema.tailorings.jobId,
          rows.map((r) => r.j.id),
        ),
      ),
    )
    .orderBy(desc(schema.tailorings.createdAt));
  const latest = new Map<string, string>();
  for (const t of tailored) if (t.jobId && !latest.has(t.jobId)) latest.set(t.jobId, t.id);

  return rows.map(({ m, j, company }) => ({
    id: j.id,
    title: j.title,
    company,
    status: m.status as TrackerStatus,
    movedAt: m.statusChangedAt?.toISOString() ?? null,
    notes: m.notes ?? "",
    tailoringId: latest.get(j.id) ?? null,
    url: j.applyUrl,
    postClosed: !!j.closedAt && j.closedAt.getTime() <= now.getTime(),
  }));
}

const isJobId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

/**
 * Moves a job to a column, or off the board with "new". `movedAt` lets Undo
 * put back the date the card had. Returns false when the job is not his.
 */
export async function moveJob(
  db: Db,
  userId: string,
  jobId: string,
  status: TrackerStatus | "new",
  movedAt: Date,
): Promise<boolean> {
  if (!isJobId(jobId)) return false;
  const rows = await db
    .update(schema.jobMatches)
    .set({ status, statusChangedAt: movedAt })
    .where(and(eq(schema.jobMatches.userId, userId), eq(schema.jobMatches.jobId, jobId)))
    .returning({ id: schema.jobMatches.id });
  return rows.length > 0;
}

/** Saves his notes on a job. Empty notes are stored as none. */
export async function setNotes(db: Db, userId: string, jobId: string, notes: string): Promise<boolean> {
  if (!isJobId(jobId)) return false;
  const text = notes.trim().slice(0, NOTES_MAX);
  const rows = await db
    .update(schema.jobMatches)
    .set({ notes: text || null })
    .where(and(eq(schema.jobMatches.userId, userId), eq(schema.jobMatches.jobId, jobId)))
    .returning({ id: schema.jobMatches.id });
  return rows.length > 0;
}
