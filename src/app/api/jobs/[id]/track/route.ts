import { ApiError, withUser } from "@/lib/api";
import { isTrackerStatus, moveJob, NOTES_MAX, setNotes } from "@/lib/jobs/tracker";
import { profileDb } from "@/lib/profile/service";

const NOT_HIS = "That job is not in your tracker.";

/**
 * POST { status, movedAt? } moves a job to a tracker column, or off the board
 * with "new". movedAt is only for Undo, which puts back the card's old date.
 * POST { notes } saves his notes on the job.
 */
export const POST = withUser<{ id: string }>(async (req, { user, params }) => {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) throw new ApiError(400, "Say what to change.");

  if ("notes" in body) {
    if (typeof body.notes !== "string") throw new ApiError(400, "Notes must be text.");
    if (body.notes.length > NOTES_MAX) throw new ApiError(400, `Keep notes under ${NOTES_MAX} characters.`);
    if (!(await setNotes(profileDb(), user.id, params.id, body.notes))) throw new ApiError(404, NOT_HIS);
    return { notes: body.notes.trim() };
  }

  const status = body.status;
  if (status !== "new" && !isTrackerStatus(status)) throw new ApiError(400, "Pick a column to move the job to.");
  const now = Date.now();
  let movedAt = new Date(now);
  if (body.movedAt !== undefined && body.movedAt !== null) {
    const t = typeof body.movedAt === "string" ? Date.parse(body.movedAt) : NaN;
    if (!Number.isFinite(t) || t > now) throw new ApiError(400, "That date is not valid.");
    movedAt = new Date(t);
  }
  if (!(await moveJob(profileDb(), user.id, params.id, status, movedAt))) throw new ApiError(404, NOT_HIS);
  return { status, movedAt: movedAt.toISOString() };
});
