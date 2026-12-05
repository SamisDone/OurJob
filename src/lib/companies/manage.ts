import { and, asc, eq, sql } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { matchesJob, queryWords } from "@/lib/jobs/search";
import { TRACKER_STATUSES } from "@/lib/jobs/tracker-view";
import { normalizeCompanyName } from "@/lib/pipeline/dedupe";
import type { Db } from "@/lib/profile/store";
import { ATS_NAME, boardPageUrl, type DetectedBoard } from "@/lib/sources/detect";
import type { AtsType } from "@/lib/sources/types";

/**
 * The Companies screen (PRD F7, DESIGN.md 5.7). Companies are shared by
 * everyone on a deployment, so only the owners change the list (add, confirm a
 * board, stop checking, remove); anyone can hide a company from their own feed,
 * which is their search preferences' excluded companies.
 */

export type CompanyRow = {
  id: string;
  name: string;
  website: string | null;
  /** "Greenhouse", or null when no board we can read is known. */
  ats: string | null;
  boardUrl: string | null;
  boardConfirmed: boolean;
  openRoles: number | null;
  lastChecked: string | null;
  discoveredVia: (typeof schema.discoveredVia.enumValues)[number];
  staffingAgency: boolean;
  paused: boolean;
  muted: boolean;
  hiddenForYou: boolean;
};

export async function listCompanies(db: Db, excludedCompanies: string[]): Promise<CompanyRow[]> {
  const hidden = new Set(excludedCompanies.map((c) => c.trim().toLowerCase()).filter(Boolean));
  const rows = await db.select().from(schema.companies).orderBy(asc(schema.companies.name));
  return rows.map((r) => {
    const ats = r.atsType && r.atsType in ATS_NAME ? (r.atsType as AtsType) : null;
    return {
      id: r.id,
      name: r.name,
      website: r.website,
      ats: ats ? ATS_NAME[ats] : null,
      boardUrl: ats && r.atsSlug ? boardPageUrl({ ats, slug: r.atsSlug }) : null,
      boardConfirmed: r.atsVerified,
      openRoles: ats ? r.openRolesCount : null,
      lastChecked: ats && r.lastCrawledAt ? r.lastCrawledAt.toISOString() : null,
      discoveredVia: r.discoveredVia,
      staffingAgency: r.isStaffingAgency,
      paused: r.paused,
      muted: r.muted,
      hiddenForYou: hidden.has(r.name.trim().toLowerCase()),
    };
  });
}

export class CompanyError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Adds a company a person found, or gives a known company without a board this
 * one. The person checked the board, so it is confirmed.
 */
export async function addCompany(
  db: Db,
  input: { name: string; website: string | null; careersUrl: string | null; board: DetectedBoard },
): Promise<{ id: string; added: boolean }> {
  const normalizedName = normalizeCompanyName(input.name);
  if (!normalizedName) throw new CompanyError(400, "Give the company a name.");
  const [taken] = await db
    .select({ name: schema.companies.name })
    .from(schema.companies)
    .where(
      and(
        eq(schema.companies.atsType, input.board.ats),
        sql`lower(${schema.companies.atsSlug}) = ${input.board.slug.toLowerCase()}`,
      ),
    );
  if (taken) throw new CompanyError(409, `That job board is already tracked as ${taken.name}.`);
  const board = {
    atsType: input.board.ats,
    atsSlug: input.board.slug,
    atsVerified: true,
    paused: false,
    consecutiveFailures: 0,
  };
  const [known] = await db
    .select({
      id: schema.companies.id,
      atsType: schema.companies.atsType,
      website: schema.companies.website,
      careersUrl: schema.companies.careersUrl,
    })
    .from(schema.companies)
    .where(eq(schema.companies.normalizedName, normalizedName));
  if (known) {
    if (known.atsType) throw new CompanyError(409, `${input.name.trim()} is already tracked on another job board.`);
    await db
      .update(schema.companies)
      .set({ ...board, website: known.website ?? input.website, careersUrl: known.careersUrl ?? input.careersUrl })
      .where(eq(schema.companies.id, known.id));
    return { id: known.id, added: false };
  }
  const [row] = await db
    .insert(schema.companies)
    .values({
      name: input.name.trim(),
      normalizedName,
      website: input.website,
      careersUrl: input.careersUrl,
      discoveredVia: "manual",
      ...board,
    })
    .returning({ id: schema.companies.id });
  return { id: row.id, added: true };
}

export async function updateCompany(
  db: Db,
  id: string,
  change: { muted?: boolean; confirmBoard?: boolean; resume?: boolean },
): Promise<void> {
  const set: Partial<typeof schema.companies.$inferInsert> = {};
  if (change.muted !== undefined) set.muted = change.muted;
  if (change.confirmBoard) set.atsVerified = true;
  // A board paused after failing five runs in a row is checked again from the next run.
  if (change.resume) Object.assign(set, { paused: false, consecutiveFailures: 0 });
  if (!Object.keys(set).length) return;
  const rows = await db
    .update(schema.companies)
    .set(set)
    .where(eq(schema.companies.id, id))
    .returning({ id: schema.companies.id });
  if (!rows.length) throw new CompanyError(404, "That company is no longer in the list.");
}

/**
 * Deletes a company and its jobs, unless someone has one of its jobs in the
 * tracker or a tailored CV made from one: then it stays, and muting stops it
 * being checked without losing their work.
 */
export async function removeCompany(db: Db, id: string): Promise<void> {
  const [inUse] = await db
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.companyId, id),
        sql`(exists (select 1 from ${schema.tailorings} t where t.job_id = ${schema.jobs.id})
          or exists (select 1 from ${schema.jobMatches} m where m.job_id = ${schema.jobs.id}
            and m.status in (${sql.join(
              TRACKER_STATUSES.map((s) => sql`${s}`),
              sql`, `,
            )})))`,
      ),
    )
    .limit(1);
  if (inUse)
    throw new CompanyError(
      409,
      "Someone saved one of its jobs or tailored a CV for one, so it stays. Stop checking it instead.",
    );
  const rows = await db
    .delete(schema.companies)
    .where(eq(schema.companies.id, id))
    .returning({ id: schema.companies.id });
  if (!rows.length) throw new CompanyError(404, "That company is no longer in the list.");
}

export type CompanyHit = { id: string; name: string; ats: string | null };

/**
 * Companies whose name or website has every word of the search, for the
 * command palette: names that start with the search first, then A to Z.
 */
export async function searchCompanies(db: Db, q: string, limit = 5): Promise<CompanyHit[]> {
  const words = queryWords(q);
  if (!words.length) return [];
  // The database narrows by the longest word; accents and the other words are matched here.
  const longest = [...words].sort((a, b) => b.length - a.length)[0].replace(/[\\%_]/g, (c) => `\\${c}`);
  const rows = await db
    .select({
      id: schema.companies.id,
      name: schema.companies.name,
      website: schema.companies.website,
      atsType: schema.companies.atsType,
    })
    .from(schema.companies)
    .where(sql`(${schema.companies.name} || ' ' || coalesce(${schema.companies.website}, '')) ilike ${`%${longest}%`}`)
    .orderBy(asc(schema.companies.name))
    .limit(200);
  const typed = words.join(" ");
  const startsWith = (name: string) => (queryWords(name).join(" ").startsWith(typed) ? 0 : 1);
  return rows
    .filter((r) => matchesJob({ title: r.name, company: r.website ?? "" }, words))
    .sort((a, b) => startsWith(a.name) - startsWith(b.name))
    .slice(0, limit)
    .map((r) => ({
      id: r.id,
      name: r.name,
      ats: r.atsType && r.atsType in ATS_NAME ? ATS_NAME[r.atsType as AtsType] : null,
    }));
}

/** The company's name for hiding it in a person's own feed. */
export async function companyName(db: Db, id: string): Promise<string> {
  const [row] = await db
    .select({ name: schema.companies.name })
    .from(schema.companies)
    .where(eq(schema.companies.id, id));
  if (!row) throw new CompanyError(404, "That company is no longer in the list.");
  return row.name;
}

/** Adds or removes a name in a person's excluded companies, matching it without case. */
export function withHidden(excluded: string[], name: string, hidden: boolean): string[] {
  const key = name.trim().toLowerCase();
  const rest = excluded.filter((c) => c.trim().toLowerCase() !== key);
  return hidden ? [...rest, name.trim()] : rest;
}

/**
 * A first guess at the company's name for the add dialog, which the person can
 * change: "acme-labs.io" or a board slug "acme-labs" to "Acme Labs".
 */
export function guessCompanyName(url: string, board: DetectedBoard | null): string {
  let label = board?.slug ?? "";
  try {
    const host = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
    if (!board || !detectsBoardHost(host)) label = host.split(".")[0];
  } catch {
    // Not a URL: the board's slug, if any.
  }
  return label
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

const detectsBoardHost = (host: string) =>
  /(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|recruitee\.com)$/.test(host);
