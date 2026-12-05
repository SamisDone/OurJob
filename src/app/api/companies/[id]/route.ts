import { z } from "zod";
import { ApiError, withUser } from "@/lib/api";
import { companyCall, requireOwner } from "@/lib/companies/api";
import { companyName, removeCompany, updateCompany, withHidden } from "@/lib/companies/manage";
import { getPreferencesOrDraft, profileDb, store } from "@/lib/profile/service";

const change = z
  .object({
    /** Anyone: hide the company from their own feed, or show it again. */
    hidden: z.boolean().optional(),
    /** Owners: stop or start checking it, confirm its board, check a paused board again. */
    muted: z.boolean().optional(),
    confirmBoard: z.literal(true).optional(),
    resume: z.literal(true).optional(),
  })
  .strict();

const checkId = (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(404, "That company is no longer in the list.");
};

/** PATCH: one change to a company, or to whether it shows in the person's own feed. */
export const PATCH = withUser<{ id: string }>(async (req, { user, params }) => {
  checkId(params.id);
  const { hidden, ...shared } = change.parse(await req.json());
  const db = profileDb();
  if (Object.keys(shared).length) {
    requireOwner(user);
    await companyCall(() => updateCompany(db, params.id, shared));
  }
  if (hidden !== undefined) {
    const name = await companyCall(() => companyName(db, params.id));
    const { data: prefs } = await getPreferencesOrDraft(user.id);
    await store.savePreferences(db, user.id, {
      ...prefs,
      excludedCompanies: withHidden(prefs.excludedCompanies, name, hidden),
    });
  }
  return { ok: true };
});

/** DELETE: removes a company and its jobs, unless someone's saved job or tailored CV uses it. */
export const DELETE = withUser<{ id: string }>(async (_req, { user, params }) => {
  checkId(params.id);
  requireOwner(user);
  await companyCall(() => removeCompany(profileDb(), params.id));
  return { ok: true };
});
