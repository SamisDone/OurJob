import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { SearchPreferences } from "@/lib/profile/schema";
import type { Db } from "@/lib/profile/store";
import { sanitizeHtml } from "@/lib/sources/html";
import { sourceLabel, toFeedJob } from "./feed";
import { stageLabel, type FeedJob } from "./view";

export type HistoryEvent = { at: string; text: string; href?: string };

export type JobDetail = {
  job: FeedJob;
  /** Sanitized again on the way out, so an older stored row cannot carry anything new. */
  descriptionHtml: string;
  descriptionText: string;
  /** The quote from the post that the remote scope was read from, when the model read it. */
  scopeEvidence?: string;
  /** The same job on other sources, after dedupe kept this one. */
  alsoSeenIn: { label: string; url: string }[];
  closed: boolean;
  dismissed: boolean;
  history: HistoryEvent[];
};

type Tailoring = { id: string; createdAt: Date; score: number | null };

const day = (d: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone }).format(d);

/**
 * What happened to this job, oldest first: when the search found it, where it
 * stands for him now, and every CV tailored to it.
 */
export function jobHistory(
  input: {
    firstSeenAt: Date;
    status: (typeof schema.matchStatus.enumValues)[number];
    statusChangedAt: Date | null;
    closedAt: Date | null;
    tailorings: Tailoring[];
  },
  now: Date,
  timeZone: string,
): HistoryEvent[] {
  const events: (HistoryEvent & { t: number })[] = [
    { t: input.firstSeenAt.getTime(), at: day(input.firstSeenAt, timeZone), text: "Found by the daily search" },
  ];
  const s = input.status;
  if (input.statusChangedAt && s !== "new") {
    const text =
      s === "seen"
        ? "Opened"
        : s === "saved"
          ? "Saved"
          : s === "dismissed"
            ? "Dismissed"
            : `Moved to ${stageLabel[s]} in the tracker`;
    events.push({ t: input.statusChangedAt.getTime(), at: day(input.statusChangedAt, timeZone), text });
  }
  for (const t of input.tailorings) {
    events.push({
      t: t.createdAt.getTime(),
      at: day(t.createdAt, timeZone),
      text: t.score === null ? "CV tailored" : `CV tailored, estimated ATS match ${t.score}`,
      href: `/tailor/${t.id}`,
    });
  }
  if (input.closedAt && input.closedAt.getTime() <= now.getTime()) {
    events.push({ t: input.closedAt.getTime(), at: day(input.closedAt, timeZone), text: "Posting closed" });
  }
  return events.sort((a, b) => a.t - b.t).map(({ at, text, href }) => (href ? { at, text, href } : { at, text }));
}

/** One of his matches, with everything the job page shows. null when the job is not his. */
export async function getJobDetail(
  db: Db,
  userId: string,
  jobId: string,
  prefs: SearchPreferences,
  now: Date,
): Promise<JobDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return null;
  const [row] = await db
    .select({ m: schema.jobMatches, j: schema.jobs, c: schema.companies })
    .from(schema.jobMatches)
    .innerJoin(schema.jobs, eq(schema.jobs.id, schema.jobMatches.jobId))
    .innerJoin(schema.companies, eq(schema.companies.id, schema.jobs.companyId))
    .where(and(eq(schema.jobMatches.userId, userId), eq(schema.jobMatches.jobId, jobId)));
  if (!row) return null;

  const [last] = await db
    .select({ startedAt: schema.pipelineRuns.startedAt })
    .from(schema.pipelineRuns)
    .where(and(isNotNull(schema.pipelineRuns.finishedAt), ne(schema.pipelineRuns.status, "failed")))
    .orderBy(desc(schema.pipelineRuns.startedAt))
    .limit(1);
  const tailorings = await db
    .select({ id: schema.tailorings.id, createdAt: schema.tailorings.createdAt, ats: schema.tailorings.atsTailored })
    .from(schema.tailorings)
    .where(and(eq(schema.tailorings.userId, userId), eq(schema.tailorings.jobId, jobId)))
    .orderBy(schema.tailorings.createdAt);

  const { m, j } = row;
  return {
    job: toFeedJob(row, prefs, now, last?.startedAt ?? null),
    // The page owns h1 and h2, so the post's own headings start at h3.
    descriptionHtml: j.descriptionHtml ? sanitizeHtml(j.descriptionHtml).replace(/<(\/?)h[12]>/g, "<$1h3>") : "",
    descriptionText: j.descriptionText,
    scopeEvidence: j.remoteScope?.evidenceQuote || undefined,
    alsoSeenIn: j.alsoSeenIn
      .filter((s) => /^https?:\/\//i.test(s.url))
      .map((s) => ({ label: sourceLabel(s.source), url: s.url })),
    closed: !!j.closedAt && j.closedAt.getTime() <= now.getTime(),
    dismissed: m.status === "dismissed",
    history: jobHistory(
      {
        firstSeenAt: j.firstSeenAt,
        status: m.status,
        statusChangedAt: m.statusChangedAt,
        closedAt: j.closedAt,
        tailorings: tailorings.map((t) => ({ id: t.id, createdAt: t.createdAt, score: t.ats?.score ?? null })),
      },
      now,
      prefs.timezone || "UTC",
    ),
  };
}
