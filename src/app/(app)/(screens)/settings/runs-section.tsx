import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  formatDuration,
  formatRunStart,
  RUN_HISTORY_SIZE,
  runHistory,
  type RunRow,
  type SourceHealth,
} from "@/lib/pipeline/run-history";
import { getPreferencesOrDraft, profileDb } from "@/lib/profile/service";

const RESULT: Record<RunRow["status"], { text: string; variant: "success" | "warning" | "destructive" | "outline" }> = {
  succeeded: { text: "Finished", variant: "success" },
  partial: { text: "Some sources failed", variant: "warning" },
  failed: { text: "Failed", variant: "destructive" },
  running: { text: "Running", variant: "outline" },
};

const num = (n: number | null) =>
  n === null ? <span className="text-muted-foreground">Unknown</span> : n.toLocaleString("en-US");

/** "Scheduled, took 2 min 46 s", "Run now"; the duration never breaks across lines. */
const howItRan = (r: RunRow) => (
  <>
    {r.trigger === "manual" ? "Run now" : "Scheduled"}
    {r.status !== "running" && r.durationMs !== null && (
      <>
        , took <span className="whitespace-nowrap">{formatDuration(r.durationMs)}</span>
      </>
    )}
  </>
);

/** Columns that phones leave out; the result moves under the start time there. */
const WIDE = "hidden md:table-cell";

/** Owner only: the last 14 daily searches and how each source did across them. */
export async function RunsSection({ userId }: { userId: string }) {
  let history: Awaited<ReturnType<typeof runHistory>>;
  let timeZone = "Asia/Dhaka";
  try {
    history = await runHistory(profileDb());
    timeZone = (await getPreferencesOrDraft(userId)).data.timezone || timeZone;
  } catch {
    return <p className="text-muted-foreground">Could not read the search history. Try again later.</p>;
  }
  const { runs, sources } = history;
  if (!runs.length)
    return (
      <p className="text-muted-foreground">
        No daily search has run yet. It runs every day at 00:30 UTC, or an owner can start one from Today.
      </p>
    );

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h3 className="font-medium">
          {runs.length === 1 ? "The last run" : `Last ${Math.min(runs.length, RUN_HISTORY_SIZE)} runs`}
        </h3>
        <div className="overflow-hidden rounded-lg border">
          <Table className="text-sm">
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                <TableHead className="h-11 w-full px-4 text-muted-foreground">Started</TableHead>
                <TableHead className={cn("h-11 px-4 text-muted-foreground", WIDE)}>Result</TableHead>
                <TableHead className={cn("h-11 px-4 text-right text-muted-foreground", WIDE)}>Fetched</TableHead>
                <TableHead className={cn("h-11 px-4 text-right text-muted-foreground", WIDE)}>Kept</TableHead>
                <TableHead className="h-11 px-4 text-right text-muted-foreground">New</TableHead>
                <TableHead className="h-11 px-4 text-right text-muted-foreground">Errors</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="h-14 max-w-0 px-4 py-3 whitespace-normal">
                    <div>{formatRunStart(r.startedAt, timeZone)}</div>
                    <div className="text-muted-foreground">{howItRan(r)}</div>
                    <Badge variant={RESULT[r.status].variant} className="mt-1.5 md:hidden">
                      {RESULT[r.status].text}
                    </Badge>
                  </TableCell>
                  <TableCell className={cn("px-4", WIDE)}>
                    <Badge variant={RESULT[r.status].variant}>{RESULT[r.status].text}</Badge>
                  </TableCell>
                  <TableCell className={cn("px-4 text-right tabular-nums", WIDE)}>{num(r.fetched)}</TableCell>
                  <TableCell className={cn("px-4 text-right tabular-nums", WIDE)}>{num(r.kept)}</TableCell>
                  <TableCell className="px-4 text-right tabular-nums">{num(r.newJobs)}</TableCell>
                  <TableCell className={cn("px-4 text-right tabular-nums", r.errors > 0 && "text-destructive")}>
                    {r.errors}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-sm text-muted-foreground">
          Fetched is every posting the sources returned; kept is what passed the role, date and location rules; new is
          what OurJob had not seen before.
        </p>
      </div>

      {sources.length > 0 && <SourcesTable sources={sources} runs={runs.length} timeZone={timeZone} />}
    </div>
  );
}

function SourcesTable({ sources, runs, timeZone }: { sources: SourceHealth[]; runs: number; timeZone: string }) {
  return (
    <div className="space-y-3">
      <h3 className="font-medium">Sources over these runs</h3>
      <div className="overflow-hidden rounded-lg border">
        <Table className="text-sm">
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              <TableHead className="h-11 w-full px-4 text-muted-foreground">Source</TableHead>
              <TableHead className={cn("h-11 px-4 text-right text-muted-foreground", WIDE)}>Last run</TableHead>
              <TableHead className="h-11 px-4 text-right text-muted-foreground">New</TableHead>
              <TableHead className="h-11 px-4 text-right text-muted-foreground">Errors</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sources.map((s) => (
              <TableRow key={s.source}>
                <TableCell className="h-14 max-w-0 px-4 py-3 whitespace-normal">
                  <div className="font-medium">{s.label}</div>
                  {s.lastError && (
                    <p className="mt-0.5 text-muted-foreground">
                      Failed in {s.failedRuns} of {runs === 1 ? "1 run" : `${runs} runs`}, last on{" "}
                      {formatRunStart(s.lastError.at, timeZone)}
                      {s.lastError.company ? ` at ${s.lastError.company}` : ""}: {s.lastError.message}
                    </p>
                  )}
                </TableCell>
                <TableCell className={cn("px-4 text-right tabular-nums", WIDE)}>
                  {s.fetchedLast === null ? <span className="text-muted-foreground">Not used</span> : s.fetchedLast}
                </TableCell>
                <TableCell className="px-4 text-right tabular-nums">{s.newJobs}</TableCell>
                <TableCell className={cn("px-4 text-right tabular-nums", s.errors > 0 && "text-destructive")}>
                  {s.errors}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-sm text-muted-foreground">
        Last run is the postings a source returned the last time it ran. A job board answers for every company on it, so
        its errors are one per company that failed.
      </p>
    </div>
  );
}
