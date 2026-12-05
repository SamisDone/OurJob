import type { TailoredResume } from "@/lib/profile/schema";
import { bulletAt } from "./pipeline";
import { validateTailored, type Issue, type ValidateContext } from "./validate";

export const BULLET_REF = /^(experience|projects):[^:]+:\d+$/;
export const MAX_BULLET_CHARS = 600;

export type BulletEditResult = { ok: true; resume: TailoredResume } | { ok: false; reasons: string[] };

/**
 * His own edit to one bullet of a tailored CV. Edits may change wording only,
 * so the validator runs again and the edit is refused when the bullet now
 * claims something its source items do not: a number, a skill or gap keyword
 * not in his profile, a tool its sources do not name, or the job post's own
 * claim. Shortening is his choice, so a dropped detail is allowed, and so are
 * words the model is told to avoid. Nothing else in the CV changes.
 */
export function editBullet(
  resume: TailoredResume,
  ref: string,
  rawText: string,
  ctx: ValidateContext,
): BulletEditResult {
  if (!BULLET_REF.test(ref) || !bulletAt(resume, ref)) {
    return { ok: false, reasons: ["That bullet is no longer in this CV. Reload the page."] };
  }
  const text = rawText.replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, reasons: ["Write the bullet, or keep the current wording."] };
  if (text.length > MAX_BULLET_CHARS) {
    return { ok: false, reasons: [`Keep a bullet under ${MAX_BULLET_CHARS} characters.`] };
  }

  const next = structuredClone(resume);
  const b = bulletAt(next, ref)!;
  b.text = text;
  b.boldPhrases = b.boldPhrases.filter((ph) => text.includes(ph));

  const { resume: checked, issues } = validateTailored(next, { ...ctx, restoreOriginals: false });
  const mine = issues.filter((i) => i.ref === ref && i.action === "fix");
  // A new number is reported by the numbers check; the fidelity check would name it again.
  const numbersReported = mine.some((i) => i.check === "numbers");
  const reasons = mine.flatMap((i) => blocking(i, numbersReported));
  if (reasons.length) return { ok: false, reasons: [...new Set(reasons)] };

  // The validator tidies the text (an em dash becomes a comma). Take only that from it.
  const tidy = bulletAt(checked, ref);
  if (tidy && tidy.sourceIds.join() === b.sourceIds.join()) {
    b.text = tidy.text;
    b.boldPhrases = b.boldPhrases.filter((ph) => tidy.text.includes(ph));
  }
  return { ok: true, resume: next };
}

/** Why an issue blocks his edit, in his words; empty when it does not. */
function blocking(i: Issue, numbersReported: boolean): string[] {
  switch (i.check) {
    case "source":
    case "numbers":
    case "gap":
    case "skills":
      return [i.message];
    case "fidelity": {
      const added = (i.detail?.added ?? []).filter((x) => !(numbersReported && /\d/.test(x)));
      return added.length
        ? [`Adds ${added.map((x) => `"${x}"`).join(", ")}, which this bullet's source in your profile does not say.`]
        : [];
    }
    default:
      return [];
  }
}
