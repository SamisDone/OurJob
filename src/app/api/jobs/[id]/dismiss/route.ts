import { ApiError, withUser } from "@/lib/api";
import { dismissJob, restoreJob, type BeforeDismiss } from "@/lib/jobs/dismiss";
import { stageLabel } from "@/lib/jobs/view";
import { profileDb } from "@/lib/profile/service";

const NOT_HIS = "That job is not in your feed.";

/**
 * POST {} hides a job from Today and answers what it was ({ previous }).
 * POST { undo: previous } puts it back, if it is still dismissed.
 */
export const POST = withUser<{ id: string }>(async (req, { user, params }) => {
  const body = (await req.json().catch(() => ({}))) as { undo?: unknown } | null;

  if (body?.undo !== undefined) {
    const u = body.undo as Partial<BeforeDismiss> | null;
    const valid =
      !!u &&
      (u.status === "new" || u.status === "seen" || u.status === "saved") &&
      (u.at === null || typeof u.at === "string");
    if (!valid) throw new ApiError(400, "Say what to put back.");
    if (!(await restoreJob(profileDb(), user.id, params.id, u as BeforeDismiss)))
      throw new ApiError(409, "That job is no longer dismissed.");
    return { restored: true };
  }

  const r = await dismissJob(profileDb(), user.id, params.id, new Date());
  if (r.ok) return { previous: r.previous };
  if (r.stage) throw new ApiError(409, `It is on your tracker as ${stageLabel[r.stage]}. Move it there instead.`);
  throw new ApiError(404, NOT_HIS);
});
