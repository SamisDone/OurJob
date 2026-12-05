import { asc, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/profile/store";

type User = typeof schema.users.$inferSelect;
type Source = typeof schema.profileSources.$inferSelect;
type Profile = typeof schema.masterProfiles.$inferSelect;
type Preferences = typeof schema.searchPreferences.$inferSelect;
type Match = typeof schema.jobMatches.$inferSelect;
type Job = typeof schema.jobs.$inferSelect;
type Tailoring = typeof schema.tailorings.$inferSelect;

export type ExportRows = {
  user: User;
  sources: Source[];
  profiles: Profile[];
  preferences: Preferences | null;
  matches: { m: Match; j: Job; company: string }[];
  tailorings: Tailoring[];
};

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

/**
 * Everything OurJob stores about one person, as one JSON document. Left out on
 * purpose: the Gemini key itself (only whether one is saved), the uploaded
 * files' bytes (their extracted text is in), and cached model answers, which
 * repeat what the profile and tailorings already hold.
 */
export function buildExport(rows: ExportRows, now: Date) {
  const { user } = rows;
  return {
    format: "ourjob-export",
    version: 1,
    exportedAt: now.toISOString(),
    leftOut: [
      "Your Gemini key (only whether one is saved and its last characters)",
      "The bytes of uploaded CV files (their extracted text is included)",
      "Cached model answers",
    ],
    account: {
      email: user.email,
      name: user.name,
      displayName: user.displayName,
      timezone: user.timezone,
      country: user.country,
      tailorModel: user.tailorModel,
      createdAt: iso(user.createdAt),
      geminiKey: user.geminiKeyEnc
        ? { saved: true, endsWith: user.geminiKeyHint, addedAt: iso(user.geminiKeyAddedAt) }
        : { saved: false },
    },
    profileSources: rows.sources.map((s) => ({
      kind: s.kind,
      originalFilename: s.originalFilename,
      extractedText: s.extractedText,
      meta: s.meta,
      fetchedAt: iso(s.fetchedAt),
      addedAt: iso(s.createdAt),
    })),
    profileVersions: rows.profiles.map((p) => ({
      version: p.version,
      current: p.isCurrent,
      confirmedAt: iso(p.confirmedAt),
      note: p.note,
      savedAt: iso(p.createdAt),
      profile: p.data,
    })),
    searchPreferences: rows.preferences?.data ?? null,
    jobs: rows.matches.map(({ m, j, company }) => ({
      jobId: j.id,
      title: j.title,
      company,
      applyUrl: j.applyUrl,
      postedAt: iso(j.postedAt),
      status: m.status,
      statusChangedAt: iso(m.statusChangedAt),
      notes: m.notes,
      fitScore: m.fitScore,
      fitReasons: m.fitReasons,
      gaps: m.gaps,
      eligibility: m.eligibility,
      scoredAt: iso(m.scoredAt),
    })),
    tailorings: rows.tailorings.map((t) => ({
      id: t.id,
      jobId: t.jobId,
      createdAt: iso(t.createdAt),
      profileVersion: t.profileVersion,
      jobPost: t.jdRaw,
      jobSpec: t.jobSpec,
      tailoredCv: t.tailored,
      latex: t.latex,
      atsMaster: t.atsMaster,
      atsTailored: t.atsTailored,
      validatorReport: t.validatorReport,
      options: t.options,
    })),
  };
}

export type DataExport = ReturnType<typeof buildExport>;

/** Reads his rows and builds the export. null when the account no longer exists. */
export async function exportUserData(db: Db, userId: string, now: Date): Promise<DataExport | null> {
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!user) return null;
  const [sources, profiles, [preferences], matches, tailorings] = await Promise.all([
    db
      .select()
      .from(schema.profileSources)
      .where(eq(schema.profileSources.userId, userId))
      .orderBy(asc(schema.profileSources.createdAt)),
    db
      .select()
      .from(schema.masterProfiles)
      .where(eq(schema.masterProfiles.userId, userId))
      .orderBy(asc(schema.masterProfiles.version)),
    db.select().from(schema.searchPreferences).where(eq(schema.searchPreferences.userId, userId)),
    db
      .select({ m: schema.jobMatches, j: schema.jobs, company: schema.companies.name })
      .from(schema.jobMatches)
      .innerJoin(schema.jobs, eq(schema.jobs.id, schema.jobMatches.jobId))
      .innerJoin(schema.companies, eq(schema.companies.id, schema.jobs.companyId))
      .where(eq(schema.jobMatches.userId, userId))
      .orderBy(asc(schema.jobMatches.createdAt)),
    db
      .select()
      .from(schema.tailorings)
      .where(eq(schema.tailorings.userId, userId))
      .orderBy(asc(schema.tailorings.createdAt)),
  ]);
  return buildExport({ user, sources, profiles, preferences: preferences ?? null, matches, tailorings }, now);
}
