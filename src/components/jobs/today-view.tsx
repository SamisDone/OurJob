"use client";

import { CircleAlert, Inbox, RotateCw, Search, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Page, PageHeader } from "@/components/shell/page-states";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { BeforeDismiss } from "@/lib/jobs/dismiss";
import { matchesJob, queryWords } from "@/lib/jobs/search";
import { feedFilters, formatClock, isSearchLate, stageLabel, type FeedFilter, type FeedJob } from "@/lib/jobs/view";
import type { RunView } from "@/lib/pipeline/manual-run";
import { runProgressText } from "@/lib/pipeline/run-progress";
import { cn } from "@/lib/utils";
import { JobSheet } from "./job-sheet";
import { JobsTable } from "./jobs-table";
import { RunSearchButton, useRunSearch, type RunControl } from "./run-search";
import { useTodayKeys } from "./today-keys";

export type TodayRun = { finishedAt: string; companies: number };

const DESCRIPTION = "Fresh remote jobs from the last 7 days, ranked by how well they fit you.";

function lastChecked(run: TodayRun, timeZone: string) {
  return `Last search at ${formatClock(run.finishedAt, timeZone)}, ${run.companies} companies checked`;
}

/** The Today screen: filters with counts, the jobs table, and the job sheet. */
export function TodayView({
  jobs: initialJobs,
  run,
  now,
  timeZone,
  tailorHref = (j) => `/tailor?job=${encodeURIComponent(j.id)}`,
  saveJob = postSave,
  dismissJob = postDismiss,
  runControl,
  initialQuery = "",
}: {
  jobs: FeedJob[];
  run: TodayRun;
  now: Date;
  timeZone: string;
  tailorHref?: (job: FeedJob) => string;
  /** Stores the star; the default calls the API. */
  saveJob?: (id: string, saved: boolean) => Promise<void>;
  /** Hides a job (key d), or with `undo` puts it back; the default calls the API. */
  dismissJob?: (id: string, undo?: BeforeDismiss) => Promise<BeforeDismiss | void>;
  /** "Run search now": the button shows only when it is set up on this deployment. */
  runControl?: RunControl;
  /** The filter box's first text (?q=, from the command palette's "Show all on Today"). */
  initialQuery?: string;
}) {
  const search = useTodaySearch(runControl);
  const [jobs, setJobs] = useState(initialJobs);
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [query, setQuery] = useState(initialQuery);
  const [openId, setOpenId] = useState<string | null>(null);
  const router = useRouter();
  const filterRef = useRef<HTMLInputElement>(null);

  const counts = useMemo(
    () =>
      Object.fromEntries(feedFilters.map((f) => [f.value, jobs.filter(f.test).length])) as Record<FeedFilter, number>,
    [jobs],
  );
  const visible = useMemo(() => {
    const test = feedFilters.find((f) => f.value === filter)!.test;
    const words = queryWords(query);
    return jobs.filter((j) => test(j) && matchesJob(j, words));
  }, [jobs, filter, query]);

  const open = jobs.find((j) => j.id === openId) ?? null;
  const onOpen = useCallback((j: FeedJob) => setOpenId(j.id), []);
  const toggleSave = (job: FeedJob) => {
    const saved = !job.saved;
    const set = (value: boolean) => setJobs((all) => all.map((j) => (j.id === job.id ? { ...j, saved: value } : j)));
    const store = (value: boolean) => {
      set(value);
      saveJob(job.id, value).catch(() => {
        set(!value);
        toast.error("That did not save. Try again.");
      });
    };
    store(saved);
    toast(saved ? "Saved." : "Removed from saved.", { action: { label: "Undo", onClick: () => store(!saved) } });
  };

  const onTracker = (job: FeedJob) => toast(`It is on your tracker as ${stageLabel[job.stage!]}.`);
  const dismiss = (job: FeedJob) => {
    if (job.stage) return onTracker(job);
    const at = jobs.findIndex((j) => j.id === job.id);
    const putBack = () =>
      setJobs((all) => (all.some((j) => j.id === job.id) ? all : [...all.slice(0, at), job, ...all.slice(at)]));
    setJobs((all) => all.filter((j) => j.id !== job.id));
    if (openId === job.id) setOpenId(null);
    dismissJob(job.id)
      .then((previous) =>
        toast("Dismissed.", {
          action: {
            label: "Undo",
            onClick: () => {
              putBack();
              if (previous)
                dismissJob(job.id, previous).catch(() => {
                  setJobs((all) => all.filter((j) => j.id !== job.id));
                  toast.error("That did not undo. Try again.");
                });
            },
          },
        }),
      )
      .catch(() => {
        putBack();
        toast.error("That did not dismiss. Try again.");
      });
  };

  useTodayKeys({
    openId,
    jobs: visible,
    open: onOpen,
    tailor: (j) => router.push(tailorHref(j)),
    openPosting: (j) => window.open(j.url, "_blank", "noopener,noreferrer"),
    toggleSave: (j) => (j.stage ? onTracker(j) : toggleSave(j)),
    dismiss,
    focusFilter: () => filterRef.current?.focus(),
  });

  const late = isSearchLate(run.finishedAt, now);

  return (
    <Page wide>
      <PageHeader
        title="Today"
        description={DESCRIPTION}
        actions={
          <>
            <RunLine search={search} idle={lastChecked(run, timeZone)} />
            {search.enabled && (
              <RunSearchButton running={search.running} starting={search.starting} onStart={search.start} />
            )}
          </>
        }
      />

      {late && (
        <Alert variant="warning" className="mb-6">
          <TriangleAlert />
          <AlertTitle>The daily search is late.</AlertTitle>
          <AlertDescription>
            The last search finished more than 30 hours ago, so newer jobs may be missing.{" "}
            {search.enabled ? "Run it now or check the GitHub Actions schedule." : "Check the GitHub Actions schedule."}
          </AlertDescription>
        </Alert>
      )}

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="Show"
          value={filter}
          onValueChange={(v) => v && setFilter(v as FeedFilter)}
          className="flex-wrap"
        >
          {feedFilters.map((f) => (
            <ToggleGroupItem key={f.value} value={f.value} className="gap-2 px-3">
              {f.label}
              <span className="text-xs text-muted-foreground">{counts[f.value]}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <InputGroup className="lg:w-72">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            ref={filterRef}
            aria-keyshortcuts="/"
            aria-label="Filter by role or company"
            placeholder="Filter by role or company"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </InputGroup>
      </div>

      {visible.length > 0 ? (
        <JobsTable jobs={visible} now={now} selectedId={openId} onOpen={onOpen} />
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>
              {filter === "saved" && !query ? "No saved jobs yet." : "No jobs match this filter."}
            </EmptyTitle>
            <EmptyDescription>
              {filter === "saved" && !query
                ? "Open a job and press Save to keep it here."
                : "Try All, or clear the search box."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      <JobSheet
        job={open}
        now={now}
        onOpenChange={(o) => !o && setOpenId(null)}
        onToggleSave={toggleSave}
        onDismiss={dismiss}
        tailorHref={tailorHref}
      />
    </Page>
  );
}

/** Hides a job from Today and answers what it was, or with undo puts it back. */
export async function postDismiss(id: string, undo?: BeforeDismiss): Promise<BeforeDismiss | void> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(id)}/dismiss`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(undo ? { undo } : {}),
  });
  if (!res.ok) throw new Error(`Dismiss answered ${res.status}`);
  if (!undo) return ((await res.json()) as { previous: BeforeDismiss }).previous;
}

/** Stars a job or takes the star off, through the API. */
export async function postSave(id: string, saved: boolean) {
  const res = await fetch(`/api/jobs/${encodeURIComponent(id)}/save`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ saved }),
  });
  if (!res.ok) throw new Error(`Save answered ${res.status}`);
}

/** Today's search controls: a finished run reloads the page, so the new jobs and "Last search" show. */
function useTodaySearch(runControl: RunControl | undefined) {
  const router = useRouter();
  return useRunSearch(runControl ?? { enabled: false, run: null }, (r: RunView) => {
    if (r.status === "failed") toast.error(runProgressText(r));
    else toast.success(runProgressText(r));
    router.refresh();
  });
}

/** The line next to the button: the run's progress while it runs, an error, or when the last search was. */
function RunLine({ search, idle }: { search: ReturnType<typeof useRunSearch>; idle: string }) {
  const text = search.error ?? (search.running && search.run ? runProgressText(search.run) : idle);
  return (
    <span aria-live="polite" className={cn("text-sm text-muted-foreground", search.error && "text-destructive")}>
      {text}
    </span>
  );
}

/** Today when the last search found nothing new, or before the first search. */
export function TodayEmpty({
  run,
  timeZone,
  runControl,
}: {
  run: TodayRun | null;
  timeZone: string;
  runControl?: RunControl;
}) {
  const search = useTodaySearch(runControl);
  return (
    <Page wide>
      <PageHeader title="Today" description={DESCRIPTION} />
      <Empty className="border border-dashed py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Inbox />
          </EmptyMedia>
          <EmptyTitle>{run ? "No new matches today." : "The first search has not run yet."}</EmptyTitle>
          <EmptyDescription>
            {run
              ? `${run.companies} companies checked at ${formatClock(run.finishedAt, timeZone)}. Jobs from the last 7 days that fit you and are open where you live show up here.`
              : "The search runs once a day and checks each company's careers page and the remote job boards. Your matches show up here after it finishes."}
          </EmptyDescription>
        </EmptyHeader>
        {(search.enabled || search.error) && (
          <EmptyContent>
            {search.enabled && (
              <RunSearchButton running={search.running} starting={search.starting} onStart={search.start} />
            )}
            {(search.running || search.error) && <RunLine search={search} idle="" />}
          </EmptyContent>
        )}
      </Empty>
    </Page>
  );
}

/** Today while the feed loads: the same layout, in skeletons. */
export function TodaySkeleton() {
  return (
    <Page wide>
      <div aria-busy aria-label="Loading jobs">
        <div className="mb-8 space-y-2.5">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-5 w-96 max-w-full" />
        </div>
        <div className="mb-4 flex gap-2">
          {[64, 120, 100, 72].map((w) => (
            <Skeleton key={w} className="h-8" style={{ width: w }} />
          ))}
        </div>
        <div className="overflow-hidden rounded-lg border">
          <div className="h-11 border-b bg-muted/50" />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex h-16 items-center gap-6 border-b px-4 last:border-0">
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-64 max-w-full" />
                <Skeleton className="h-3.5 w-32" />
              </div>
              <Skeleton className="h-5 w-28" />
              <Skeleton className="hidden h-4 w-24 md:block" />
              <Skeleton className="hidden h-4 w-20 md:block" />
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}

/** TodayError for the real page: Try again reloads the feed from the server. */
export function TodayLoadError() {
  const router = useRouter();
  return <TodayError onRetry={() => router.refresh()} />;
}

/** Today when the feed could not load. */
export function TodayError({ onRetry }: { onRetry?: () => void }) {
  return (
    <Page wide>
      <PageHeader title="Today" description={DESCRIPTION} />
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>The job feed did not load.</AlertTitle>
        <AlertDescription>
          The database did not answer in time. Your jobs are safe; try again in a moment.
        </AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RotateCw data-icon="inline-start" />
            Try again
          </Button>
        </AlertAction>
      </Alert>
    </Page>
  );
}
