import { z } from "zod";
import { withUser } from "@/lib/api";
import { MAX_BULLET_CHARS } from "@/lib/tailor/edit";
import { editTailoredBullet, setGapIgnored } from "@/lib/tailor/service";

const bodySchema = z.discriminatedUnion("op", [
  /** His rewording of one bullet; the validator runs again. */
  z.object({ op: z.literal("editBullet"), ref: z.string().max(200), text: z.string().max(MAX_BULLET_CHARS * 2) }),
  /** "Not for this job" on a missing keyword, or showing it again. */
  z.object({ op: z.literal("ignoreGap"), term: z.string().trim().min(1).max(120), ignored: z.boolean() }),
]);

/**
 * PATCH { op: "editBullet", ref, text } answers { ok: true }, or
 * { ok: false, reasons } when the validator refuses the wording.
 * PATCH { op: "ignoreGap", term, ignored } answers { ignoredGaps }.
 */
export const PATCH = withUser<{ id: string }>(async (req, { user, params }) => {
  const body = bodySchema.parse(await req.json());
  if (body.op === "editBullet") return editTailoredBullet(user.id, params.id, body.ref, body.text);
  return { ignoredGaps: await setGapIgnored(user.id, params.id, body.term, body.ignored) };
});
