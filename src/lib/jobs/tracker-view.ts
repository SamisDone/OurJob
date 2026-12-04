/** What the tracker board shows, safe to import in the browser. The database side is in ./tracker. */

export const TRACKER_STATUSES = ["saved", "applied", "interviewing", "offer", "closed"] as const;
export type TrackerStatus = (typeof TRACKER_STATUSES)[number];

export const trackerColumns: { status: TrackerStatus; label: string; empty: string }[] = [
  { status: "saved", label: "Saved", empty: "Save a job on Today to keep it here." },
  { status: "applied", label: "Applied", empty: "Move a job here once you send the application." },
  { status: "interviewing", label: "Interviewing", empty: "Jobs with an interview booked." },
  { status: "offer", label: "Offer", empty: "Offers you are weighing." },
  { status: "closed", label: "Closed", empty: "Rejections, withdrawals and posts that closed." },
];

export const isTrackerStatus = (v: unknown): v is TrackerStatus =>
  typeof v === "string" && (TRACKER_STATUSES as readonly string[]).includes(v);

export const NOTES_MAX = 4000;

export type TrackerCard = {
  /** The job's id, which is also how the API names it. */
  id: string;
  title: string;
  company: string;
  status: TrackerStatus;
  /** ISO time it reached this column. null for rows saved before the date was kept. */
  movedAt: string | null;
  notes: string;
  /** The newest CV tailored for this job, if any. */
  tailoringId: string | null;
  url: string;
  /** The post was taken down or expired. */
  postClosed: boolean;
};

/** "Moved today", "Moved yesterday", "Moved 12 Nov". Calendar days in his time zone. */
export function formatMoved(movedAt: string | null, now: Date, timeZone: string): string {
  if (!movedAt) return "Date not kept";
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
  const then = new Date(movedAt);
  if (day(then) === day(now)) return "Moved today";
  if (day(then) === day(new Date(now.getTime() - 86_400_000))) return "Moved yesterday";
  const sameYear =
    new Intl.DateTimeFormat("en", { year: "numeric", timeZone }).format(then) ===
    new Intl.DateTimeFormat("en", { year: "numeric", timeZone }).format(now);
  const date = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone,
  }).format(then);
  return `Moved ${date}`;
}
