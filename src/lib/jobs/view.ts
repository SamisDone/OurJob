import type { Salary } from "./types";

/**
 * What the Today table and the job sheet show for one job, and the plain
 * labels for its numbers. Unknown values stay unknown (golden rule 9).
 */

export type Eligibility = "eligible" | "unclear" | "ineligible";

export type FeedJob = {
  id: string;
  title: string;
  company: string;
  /** First seen in the last 14 days. */
  newCompany: boolean;
  /** New since the last visit. */
  isNew: boolean;
  saved: boolean;
  /** Further along in the tracker than saved. The star is replaced by this stage. */
  stage?: "applied" | "interviewing" | "offer" | "closed";
  /** Where the job came from, for the source line: "Careers page (Ashby)", "Himalayas". */
  source: string;
  /** The job's page on the board it came from, for the source link their terms ask for. */
  sourceUrl?: string;
  /** Company-direct (tier 1) or a job board or aggregator. */
  direct: boolean;
  where: string;
  eligibility: Eligibility;
  /** Why eligibility is unclear, quoted from the post. */
  eligibilityNote?: string;
  /** Yearly pay in USD. null when the post does not say. */
  pay: { min: number; max?: number; approx: boolean } | null;
  /** Pay as the post gave it, when that was not yearly USD: "€70k to €90k a year". */
  payOriginal?: string;
  /** ISO date. null when no source gives a reliable date. */
  postedAt: string | null;
  /** 0 to 100. null until scored. */
  fit: number | null;
  reasons: string[];
  missing: string[];
  url: string;
};

export const stageLabel: Record<NonNullable<FeedJob["stage"]>, string> = {
  applied: "Applied",
  interviewing: "Interviewing",
  offer: "Offer",
  closed: "Closed",
};

export type MatchTone = "success" | "warning" | "secondary" | "outline";

/** "88, Strong match". Strong from 80, partial from 60. */
export function matchLabel(fit: number | null): { text: string; label: string; tone: MatchTone } {
  if (fit === null) return { text: "Not scored yet", label: "Not scored yet", tone: "outline" };
  const label = fit >= 80 ? "Strong match" : fit >= 60 ? "Partial match" : "Weak match";
  const tone: MatchTone = fit >= 80 ? "success" : fit >= 60 ? "warning" : "secondary";
  return { text: `${fit}, ${label}`, label, tone };
}

export const isStrongMatch = (job: Pick<FeedJob, "fit">) => job.fit !== null && job.fit >= 80;

const k = (n: number) => `$${Math.round(n / 1000)}k`;

/** "$95k to $130k", "approx. $64k", or "Not listed". Always per year, in USD. */
export function formatPay(pay: FeedJob["pay"]): string {
  if (!pay) return "Not listed";
  const range = pay.max && pay.max !== pay.min ? `${k(pay.min)} to ${k(pay.max)}` : k(pay.min);
  return pay.approx ? `approx. ${range}` : range;
}

const per = { year: "a year", month: "a month", day: "a day", hour: "an hour" } as const;

/** "€70k", "€5,000", "CHF 120k", "$52.50". Unknown currency codes are written after the number. */
function amount(n: number, currency: string): string {
  const short = n >= 10_000;
  const value = short ? Math.round(n / 1000) : n;
  let text: string;
  try {
    text = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
    }).format(value);
  } catch {
    text = `${value.toLocaleString("en-US")} ${currency}`;
    return short ? text.replace(` ${currency}`, `k ${currency}`) : text;
  }
  return short ? `${text}k` : text;
}

/** Pay in the post's own currency and period, or undefined when it is yearly USD (the dollar figure says it all). */
export function formatOriginalPay(
  salary: Pick<Salary, "min" | "max" | "currency" | "period"> | null,
): string | undefined {
  if (!salary || (salary.currency === "USD" && salary.period === "year")) return undefined;
  const lo = salary.min ?? salary.max;
  if (!lo) return undefined;
  const hi = salary.max && salary.max !== lo ? salary.max : undefined;
  const range = hi ? `${amount(lo, salary.currency)} to ${amount(hi, salary.currency)}` : amount(lo, salary.currency);
  return `${range} ${per[salary.period]}`;
}

/**
 * The pay line in the job sheet and on the job page: "€70k to €90k a year, approx. $76k to $97k",
 * "$95k to $130k a year", or the post's own figures when they could not be converted. null when unknown.
 */
export function payLine(job: Pick<FeedJob, "pay" | "payOriginal">): string | null {
  if (job.pay && job.payOriginal) return `${job.payOriginal}, approx. ${formatPay({ ...job.pay, approx: false })}`;
  if (job.pay) return `${formatPay(job.pay)} a year`;
  return job.payOriginal ?? null;
}

/** The Today table's pay cell: yearly dollars, else the post's own figures, else "Not listed". */
export const tablePay = (job: Pick<FeedJob, "pay" | "payOriginal">) =>
  job.pay ? formatPay(job.pay) : (job.payOriginal ?? "Not listed");

const DAY = 86_400_000;

/** "Today", "Yesterday", "3 days ago", or "Date unknown". Counted in whole days in UTC. */
export function formatPosted(postedAt: string | null, now: Date): string {
  if (!postedAt) return "Date unknown";
  const day = (d: Date) => Math.floor(d.getTime() / DAY);
  const days = day(now) - day(new Date(postedAt));
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

/** "6:32 AM" in his time zone. */
export function formatClock(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(iso));
}

/** The daily search is late when the last one finished more than 30 hours ago. */
export const isSearchLate = (finishedAt: string, now: Date) => now.getTime() - Date.parse(finishedAt) > 30 * 3_600_000;

export const eligibilityLabel: Record<Eligibility, { text: string; tone: "success" | "warning" | "destructive" }> = {
  eligible: { text: "Open to you", tone: "success" },
  unclear: { text: "Location unclear", tone: "warning" },
  ineligible: { text: "Not open to you", tone: "destructive" },
};

export type FeedFilter = "all" | "strong" | "pay" | "saved";

export const feedFilters: { value: FeedFilter; label: string; test: (j: FeedJob) => boolean }[] = [
  { value: "all", label: "All", test: () => true },
  { value: "strong", label: "Strong match", test: isStrongMatch },
  { value: "pay", label: "Pay listed", test: (j) => j.pay !== null },
  { value: "saved", label: "Saved", test: (j) => j.saved || !!j.stage },
];
