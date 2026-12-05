/** Shapes from docs/JOB_SOURCES.md and docs/ATS_SCORING.md. */

export type RemoteScope = {
  kind: "worldwide" | "regions" | "countries" | "unknown";
  regions?: string[];
  countries?: string[]; // ISO 3166-1 alpha-2
  timezones?: { minUtcOffset: number; maxUtcOffset: number } | null;
  notes?: string;
  evidenceQuote?: string;
  confidence: "structured" | "parsed" | "llm";
};

export type Salary = {
  min?: number;
  max?: number;
  currency: string;
  period: "year" | "month" | "hour" | "day";
  annualUsdMin?: number;
  annualUsdMax?: number;
  source: "structured" | "parsed_text" | "board";
};

export type Attribution = { label: string; url: string };

export type Workplace = "remote" | "hybrid" | "onsite" | "unknown";
export type EmploymentType = "full_time" | "part_time" | "contract" | "internship" | "temporary";
export type PostedAtSource = "source_field" | "jsonld" | "first_seen" | "unknown";

export type AtsReport = {
  score: number;
  components: { id: string; label: string; points: number; max: number; detail: string }[];
  matched: { term: string; importance: "must" | "nice"; locations: string[] }[];
  missing: { term: string; importance: "must" | "nice"; inProfile: boolean }[];
  checks: { id: string; label: string; pass: boolean; fix?: string }[];
};

/** What the validator found, kept with a tailoring: every issue, what was removed for accuracy, and timings. */
export type ValidatorReport = {
  issues: { check: string; ref: string; message: string; action: "fixed" | "fix" | "report" }[];
  removed: { ref: string; text: string; reasons: string[] }[];
  fixRounds: number;
  firstPassClean: boolean;
  timings: { parseMs: number; tailorMs: number; fixMs: number[]; totalMs: number };
  /** Bullets he reworded himself after tailoring, each checked by the validator again. */
  edits?: { ref: string; at: string }[];
};

export type PipelineStats = {
  sources: Record<string, { fetched: number; new: number; errors: number }>;
  companiesCrawled: number;
  jobsScored: number;
  llmCalls: number;
  /** Jobs kept after the role, date and location rules (the rest are not stored). */
  jobsStored?: number;
  jobsClosed?: number;
  /** Company boards found in job-board apply links and added to tracking. */
  companiesDiscovered?: number;
  /** Housekeeping at the end of the run: closed jobs and old model answers deleted. */
  jobsDeleted?: number;
  cacheRowsDeleted?: number;
  durationMs?: number;
  /** Where the run is, for the progress line while it runs. */
  stage?: RunStage;
  /** Companies this run checks (the job boards come on top). */
  companiesPlanned?: number;
  /** Postings fetched from every source, before dedupe and the rules. */
  jobsFetched?: number;
  /** The GitHub Actions run page, for a run started from the app. */
  actionsUrl?: string;
};

export type RunStage = "queued" | "fetching" | "storing" | "scoring" | "done";
