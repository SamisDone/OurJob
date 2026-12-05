import { and, eq, inArray } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/profile/store";

/** What a job was before it was dismissed, for Undo. `at` is the old "date moved" (ISO) or null. */
export type BeforeDismiss = { status: "new" | "seen" | "saved"; at: string | null };
export type Stage = "applied" | "interviewing" | "offer" | "closed";

/** Today can dismiss what is on Today: new, seen or saved. A job further along stays on his tracker. */
const DISMISSIBLE = ["new", "seen", "saved"] as const;
const isJobId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

const mine = (userId: string, jobId: string) =>
  and(eq(schema.jobMatches.userId, userId), eq(schema.jobMatches.jobId, jobId));

/**
 * Hides a job from Today (DESIGN.md 5.3, `d`). Returns what it was so Undo can
 * put it back; for a job past Saved it returns that stage and changes nothing.
 * `stage: null` means the job is not one of his.
 */
export async function dismissJob(
  db: Db,
  userId: string,
  jobId: string,
  now: Date,
): Promise<{ ok: true; previous: BeforeDismiss } | { ok: false; stage: Stage | null }> {
  if (!isJobId(jobId)) return { ok: false, stage: null };
  const [row] = await db
    .select({ status: schema.jobMatches.status, at: schema.jobMatches.statusChangedAt })
    .from(schema.jobMatches)
    .where(mine(userId, jobId));
  if (!row) return { ok: false, stage: null };
  if (!(DISMISSIBLE as readonly string[]).includes(row.status)) {
    return { ok: false, stage: row.status === "dismissed" ? null : (row.status as Stage) };
  }
  const updated = await db
    .update(schema.jobMatches)
    .set({ status: "dismissed", statusChangedAt: now })
    .where(and(mine(userId, jobId), inArray(schema.jobMatches.status, [...DISMISSIBLE])))
    .returning({ id: schema.jobMatches.id });
  if (!updated.length) return { ok: false, stage: null };
  return { ok: true, previous: { status: row.status as BeforeDismiss["status"], at: row.at?.toISOString() ?? null } };
}

/** Undo: puts a dismissed job back as it was. Does nothing if it is no longer dismissed. */
export async function restoreJob(db: Db, userId: string, jobId: string, previous: BeforeDismiss): Promise<boolean> {
  if (!isJobId(jobId) || !(DISMISSIBLE as readonly string[]).includes(previous.status)) return false;
  const at = previous.at ? new Date(previous.at) : null;
  if (at && !Number.isFinite(at.getTime())) return false;
  const rows = await db
    .update(schema.jobMatches)
    .set({ status: previous.status, statusChangedAt: at })
    .where(and(mine(userId, jobId), eq(schema.jobMatches.status, "dismissed")))
    .returning({ id: schema.jobMatches.id });
  return rows.length > 0;
}
