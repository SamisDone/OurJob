import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { countryName } from "@/lib/geo";
import { feedScore } from "@/lib/pipeline/rank";
import type { SearchPreferences } from "@/lib/profile/schema";
import type { Db } from "@/lib/profile/store";
import { ADAPTERS } from "@/lib/sources/boards";
import { FEEDS, type FeedId } from "@/lib/sources/feeds";
import type { AtsType } from "@/lib/sources/types";
import type { RemoteScope, Salary, Workplace } from "./types";
import { isTrackerStatus } from "./tracker-view";
import { formatOriginalPay, type FeedJob } from "./view";

const DAY = 86_400_000;
const FRESH_DAYS = 7;

export type FeedRun = { finishedAt: string; companies: number };

/**
 * "Remote, worldwide", "Remote, APAC, Bangladesh", "Remote, location not stated", or the office location.
 * A long country list (Himalayas often names 100 or more) is shortened around his country.
 */
export function whereOf(workplace: Workplace, scope: RemoteScope | null, locationRaw: string, home?: string): string {
  if (workplace !== "remote") return locationRaw || "Location not stated";
  if (!scope || scope.kind === "unknown") return "Remote, location not stated";
  if (scope.kind === "worldwide") return "Remote, worldwide";
  const countries = scope.countries ?? [];
  if (countries.length > 3) {
    const lead = home && countries.includes(home) ? home : countries[0];
    return ["Remote", ...(scope.regions ?? []), `${countryName(lead)} and ${countries.length - 1} more countries`].join(
      ", ",
    );
  }
  return ["Remote", ...(scope.regions ?? []), ...countries.map((c) => countryName(c))].join(", ");
}

/** Yearly USD for the table. Anything converted from another period or currency is marked approximate. */
export function payOf(salary: Salary | null): FeedJob["pay"] {
  const min = salary?.annualUsdMin ?? salary?.annualUsdMax;
  if (!salary || !min) return null;
  return {
    min,
    max: salary.annualUsdMax,
    approx: salary.currency !== "USD" || salary.period !== "year",
  };
}

type MatchRow = {
  m: typeof schema.jobMatches.$inferSelect;
  j: typeof schema.jobs.$inferSelect;
  c: typeof schema.companies.$inferSelect;
};

/** One stored match as the Today table and the job sheet show it. `lastRunStart` decides "New". */
export function toFeedJob(
  { m, j, c }: MatchRow,
  prefs: SearchPreferences,
  now: Date,
  lastRunStart: Date | null,
): FeedJob {
  return {
    id: j.id,
    title: j.title,
    company: c.name,
    newCompany: c.discoveredVia !== "seed" && now.getTime() - c.createdAt.getTime() < 14 * DAY,
    isNew: !!lastRunStart && j.firstSeenAt.getTime() >= lastRunStart.getTime(),
    saved: m.status === "saved",
    stage: isTrackerStatus(m.status) && m.status !== "saved" ? m.status : undefined,
    source: sourceLabel(j.source),
    sourceUrl: j.attribution?.url,
    direct: j.tier === 1,
    where: whereOf(j.workplace, j.remoteScope, j.locationRaw, prefs.country),
    eligibility: m.eligibility,
    eligibilityNote: j.remoteScope?.confidence === "llm" ? j.remoteScope.evidenceQuote : undefined,
    pay: payOf(j.salary),
    payOriginal: formatOriginalPay(j.salary),
    postedAt: j.postedAt?.toISOString() ?? null,
    fit: m.fitScore,
    reasons: m.fitReasons,
    missing: m.gaps,
    url: j.applyUrl,
  };
}

/** "Careers page (Ashby)", "Himalayas", or the raw source id for one we no longer run. */
export const sourceLabel = (source: string) =>
  ADAPTERS[source as AtsType]?.label ?? FEEDS[source as FeedId]?.label ?? source;

/**
 * Today: his matches posted in the last 7 days that are still open, not
 * dismissed, and open to him or unclear, ranked by feed score. A staffing
 * agency, a muted company and pay under his minimum stay hidden when he
 * asked for that.
 */
export async function getFeed(
  db: Db,
  userId: string,
  prefs: SearchPreferences,
  now: Date,
): Promise<{ jobs: FeedJob[]; run: FeedRun | null }> {
  const [last] = await db
    .select()
    .from(schema.pipelineRuns)
    // A failed run (GitHub refused to start it, or it died) checked nothing worth naming as the last search.
    .where(and(isNotNull(schema.pipelineRuns.finishedAt), ne(schema.pipelineRuns.status, "failed")))
    .orderBy(desc(schema.pipelineRuns.startedAt))
    .limit(1);
  const rows = await db
    .select({ m: schema.jobMatches, j: schema.jobs, c: schema.companies })
    .from(schema.jobMatches)
    .innerJoin(schema.jobs, eq(schema.jobs.id, schema.jobMatches.jobId))
    .innerJoin(schema.companies, eq(schema.companies.id, schema.jobs.companyId))
    .where(
      and(
        eq(schema.jobMatches.userId, userId),
        ne(schema.jobMatches.status, "dismissed"),
        ne(schema.jobMatches.eligibility, "ineligible"),
        // Himalayas jobs carry their expiry date as a future close date.
        or(isNull(schema.jobs.closedAt), gt(schema.jobs.closedAt, now)),
        gte(schema.jobs.postedAt, new Date(now.getTime() - FRESH_DAYS * DAY)),
        eq(schema.companies.muted, false),
      ),
    );

  const excluded = new Set(prefs.excludedCompanies.map((c) => c.trim().toLowerCase()));
  const jobs = rows
    .filter(({ c }) => !excluded.has(c.name.toLowerCase()) && (prefs.showStaffingAgencies || !c.isStaffingAgency))
    .filter(({ j }) => {
      const max = j.salary?.annualUsdMax ?? j.salary?.annualUsdMin;
      if (prefs.hideBelowMinimum && prefs.minAnnualUsd && max && max < prefs.minAnnualUsd) return false;
      return prefs.showUnlistedPay || !!max;
    })
    .map(({ m, j, c }) => ({
      score: feedScore(
        {
          fit: m.fitScore,
          prefilter: m.prefilterScore,
          annualUsdMax: j.salary?.annualUsdMax ?? j.salary?.annualUsdMin,
          postedAt: j.postedAt,
          tier: j.tier,
          wellKnown: c.isWellKnown,
          openRoles: c.openRolesCount,
        },
        prefs,
        now,
      ),
      job: toFeedJob({ m, j, c }, prefs, now, last?.startedAt ?? null),
    }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.job);

  return {
    jobs,
    run: last?.finishedAt
      ? { finishedAt: last.finishedAt.toISOString(), companies: last.stats?.companiesCrawled ?? 0 }
      : null,
  };
}

/**
 * Saved or back to new: the Today star. It only moves a job between new, seen
 * and saved, so a job he applied to never falls back to new from Today.
 * Returns false when the job is not one of his matches.
 */
export async function setSaved(db: Db, userId: string, jobId: string, saved: boolean): Promise<boolean> {
  const mine = and(eq(schema.jobMatches.userId, userId), eq(schema.jobMatches.jobId, jobId));
  await db
    .update(schema.jobMatches)
    .set({ status: saved ? "saved" : "new", statusChangedAt: new Date() })
    .where(
      and(mine, saved ? inArray(schema.jobMatches.status, ["new", "seen"]) : eq(schema.jobMatches.status, "saved")),
    );
  const [row] = await db.select({ id: schema.jobMatches.id }).from(schema.jobMatches).where(mine);
  return !!row;
}

/** The job post as text for the tailor paste box, when the job is one of his matches. */
export async function jobPostText(db: Db, userId: string, jobId: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return null;
  const [row] = await db
    .select({
      title: schema.jobs.title,
      company: schema.companies.name,
      location: schema.jobs.locationRaw,
      text: schema.jobs.descriptionText,
    })
    .from(schema.jobMatches)
    .innerJoin(schema.jobs, eq(schema.jobs.id, schema.jobMatches.jobId))
    .innerJoin(schema.companies, eq(schema.companies.id, schema.jobs.companyId))
    .where(and(eq(schema.jobMatches.userId, userId), eq(schema.jobMatches.jobId, jobId)));
  return row ? `${row.title}\n${row.company}\n${row.location}\n\n${row.text}` : null;
}
