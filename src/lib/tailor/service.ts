import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { ApiError } from "@/lib/api";
import { buildCvDocument } from "@/lib/cv/build";
import { db, schema } from "@/lib/db/client";
import { renderLatex } from "@/lib/latex/render";
import { getUserLLMProvider, userCacheStore } from "@/lib/llm";
import { DEFAULT_TAILOR_OPTIONS, type TailorOptions } from "@/lib/llm/prompts/p3-tailor";
import { masterProfileSchema } from "@/lib/profile/schema";
import { getCurrentProfile } from "@/lib/profile/store";
import { getTailorModel } from "@/lib/settings/store";
import { editBullet } from "./edit";
import { splitKeywords } from "./keywords";
import { tailorCv, type TailorStage } from "./pipeline";
import { atsReports } from "./report";

/** What "Tailor again" may change. Spelling and the model stay as they were. */
export const retailorOptionsSchema = z.object({
  pages: z.union([z.literal(1), z.literal(2)]),
  tone: z.enum(["concise", "detailed"]),
  emphasis: z.string().trim().max(200).optional(),
});
export type RetailorOptions = z.infer<typeof retailorOptionsSchema>;

/** A tailoring's saved options: the prompt's, the model tier, and the missing keywords he hid for this job. */
export type StoredOptions = TailorOptions & { model?: "standard" | "thorough"; ignoredGaps?: string[] };

export function storedOptions(raw: Record<string, unknown> | null | undefined): StoredOptions {
  const o = (raw ?? {}) as Partial<StoredOptions>;
  return {
    pages: o.pages === 2 ? 2 : 1,
    spelling: o.spelling === "UK" ? "UK" : "US",
    tone: o.tone === "detailed" ? "detailed" : "concise",
    ...(typeof o.emphasis === "string" && o.emphasis ? { emphasis: o.emphasis } : {}),
    ...(o.model ? { model: o.model } : {}),
    ignoredGaps: Array.isArray(o.ignoredGaps) ? o.ignoredGaps.filter((x) => typeof x === "string") : [],
  };
}

export type TailorRequest = {
  jd: string;
  /** The job in his feed this post came from ("Tailor CV" on Today), so its page lists the CV. */
  jobId?: string | null;
  options?: Partial<StoredOptions>;
};

/**
 * Tailors his confirmed profile to one pasted job post and saves the result:
 * the job spec, the validated CV, its LaTeX, and the master and tailored
 * scores. Returns the new tailoring's id.
 */
export async function runTailoring(
  userId: string,
  req: TailorRequest,
  onStage?: (s: TailorStage) => void,
  signal?: AbortSignal,
): Promise<string> {
  const current = await getCurrentProfile(db, userId);
  if (!current?.confirmedAt) throw new ApiError(409, "Confirm your profile first. Tailoring only uses facts from it.");
  const profile = current.data;
  const tier = (await getTailorModel(db, userId)) === "thorough" ? "thorough" : "standard";
  const all = storedOptions({ ...DEFAULT_TAILOR_OPTIONS, ...req.options });
  const prompt: TailorOptions = {
    pages: all.pages,
    spelling: all.spelling,
    tone: all.tone,
    ...(all.emphasis ? { emphasis: all.emphasis } : {}),
  };
  const jobId = await knownJob(req.jobId);
  const res = await tailorCv(
    req.jd,
    profile,
    {
      // His own key for both: the job post he pastes and his profile go to Google under his agreement.
      provider: await getUserLLMProvider(userId, tier),
      jobProvider: await getUserLLMProvider(userId, "standard"),
      cache: userCacheStore(userId),
      onStage,
      signal,
    },
    prompt,
  );
  // Past the deadline he has already been told it failed: save nothing he would find later.
  signal?.throwIfAborted();
  const latex = renderLatex(buildCvDocument(profile, res.resume));
  const ats = atsReports(res.spec, profile, res.resume);
  const [row] = await db
    .insert(schema.tailorings)
    .values({
      userId,
      jobId,
      jdRaw: req.jd,
      jdClean: res.cleaned,
      jobSpec: res.spec,
      tailored: res.resume,
      validatorReport: {
        issues: res.finalIssues,
        removed: res.removed,
        fixRounds: res.fixRounds,
        firstPassClean: !res.firstIssues.some((i) => i.action === "fix"),
        timings: res.timings,
      },
      latex,
      atsMaster: ats.master,
      atsTailored: ats.tailored,
      options: { ...prompt, model: tier, ignoredGaps: all.ignoredGaps },
      profileVersion: current.version,
    })
    .returning({ id: schema.tailorings.id });
  return row.id;
}

/** The job id when it names a job that still exists (housekeeping may have deleted it); else null. */
async function knownJob(id: string | null | undefined): Promise<string | null> {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select({ id: schema.jobs.id }).from(schema.jobs).where(eq(schema.jobs.id, id));
  return row?.id ?? null;
}

/**
 * "Tailor again": the same job post and job, with his current profile (it
 * may have changed through "I have this") and the options he picked now.
 */
export async function retailorRequest(userId: string, fromId: string, options?: RetailorOptions): Promise<TailorRequest> {
  const row = await getTailoring(userId, fromId);
  if (!row) throw new ApiError(404, "That tailored CV no longer exists.");
  const before = storedOptions(row.options);
  return {
    jd: row.jdRaw,
    jobId: row.jobId,
    options: {
      ...before,
      ...(options ?? {}),
      // An emptied emphasis field means no emphasis.
      emphasis: options ? options.emphasis || undefined : before.emphasis,
    },
  };
}

/**
 * His own rewording of one bullet. The validator checks it against the
 * profile version the CV was made from; when it passes, the LaTeX and the
 * score are made again. Returns the reasons when it does not pass.
 */
export async function editTailoredBullet(
  userId: string,
  id: string,
  ref: string,
  text: string,
): Promise<{ ok: true } | { ok: false; reasons: string[] }> {
  const row = await getTailoring(userId, id);
  if (!row?.tailored || !row.jobSpec) throw new ApiError(404, "That tailored CV no longer exists.");
  const profile = await getProfileVersion(userId, row.profileVersion);
  if (!profile) throw new ApiError(404, "The profile this CV was made from no longer exists.");
  const { matched, gaps } = splitKeywords(row.jobSpec, profile);
  const out = editBullet(row.tailored, ref, text, {
    profile,
    matched,
    gaps,
    pages: storedOptions(row.options).pages,
    jobText: row.jdClean,
  });
  if (!out.ok) return out;
  const ats = atsReports(row.jobSpec, profile, out.resume);
  const report = row.validatorReport;
  await db
    .update(schema.tailorings)
    .set({
      tailored: out.resume,
      latex: renderLatex(buildCvDocument(profile, out.resume)),
      atsTailored: ats.tailored,
      ...(report && {
        validatorReport: { ...report, edits: [...(report.edits ?? []), { ref, at: new Date().toISOString() }] },
      }),
      updatedAt: new Date(),
    })
    .where(and(eq(schema.tailorings.id, id), eq(schema.tailorings.userId, userId)));
  return { ok: true };
}

/** "Not for this job": hides a missing keyword on this tailoring, or shows it again. */
export async function setGapIgnored(userId: string, id: string, term: string, ignored: boolean): Promise<string[]> {
  const row = await getTailoring(userId, id);
  if (!row) throw new ApiError(404, "That tailored CV no longer exists.");
  const opts = storedOptions(row.options);
  const set = new Set(opts.ignoredGaps);
  if (ignored) set.add(term);
  else set.delete(term);
  const ignoredGaps = [...set].slice(0, 100);
  await db
    .update(schema.tailorings)
    .set({ options: { ...row.options, ignoredGaps }, updatedAt: new Date() })
    .where(and(eq(schema.tailorings.id, id), eq(schema.tailorings.userId, userId)));
  return ignoredGaps;
}

export async function getTailoring(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select()
    .from(schema.tailorings)
    .where(and(eq(schema.tailorings.id, id), eq(schema.tailorings.userId, userId)));
  return row ?? null;
}

/** His recent tailorings, newest first, for the history list. */
export async function listTailorings(userId: string, limit = 10) {
  const rows = await db
    .select({
      id: schema.tailorings.id,
      createdAt: schema.tailorings.createdAt,
      jobSpec: schema.tailorings.jobSpec,
      atsTailored: schema.tailorings.atsTailored,
    })
    .from(schema.tailorings)
    .where(eq(schema.tailorings.userId, userId))
    .orderBy(desc(schema.tailorings.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    title: r.jobSpec?.title ?? "Untitled job",
    company: r.jobSpec?.company ?? null,
    score: r.atsTailored?.score ?? null,
  }));
}

/** The profile as it was when a tailoring was made, so names and dates match the saved CV. */
export async function getProfileVersion(userId: string, version: number | null) {
  if (version === null) return (await getCurrentProfile(db, userId))?.data ?? null;
  const [row] = await db
    .select({ data: schema.masterProfiles.data })
    .from(schema.masterProfiles)
    .where(and(eq(schema.masterProfiles.userId, userId), eq(schema.masterProfiles.version, version)));
  // Parsed, so versions saved before a field existed get its default (publications, extraSections).
  return row ? masterProfileSchema.parse(row.data) : null;
}
