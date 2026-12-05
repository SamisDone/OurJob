"use client";

import { Bookmark, EyeOff, ExternalLink, FileText, SquareKanban, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/page-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { JobDetail } from "@/lib/jobs/detail";
import type { BeforeDismiss } from "@/lib/jobs/dismiss";
import { eligibilityLabel, formatPosted, payLine, stageLabel } from "@/lib/jobs/view";
import { Fact } from "./job-sheet";
import { MatchBadge } from "./match-badge";
import { postDismiss, postSave } from "./today-view";

/** The job page: the full post on the left, the facts, fit and history beside it. */
export function JobDetailView({
  detail,
  now,
  saveJob = postSave,
  dismissJob = postDismiss,
}: {
  detail: JobDetail;
  now: Date;
  saveJob?: (id: string, saved: boolean) => Promise<void>;
  dismissJob?: (id: string, undo?: BeforeDismiss) => Promise<BeforeDismiss | void>;
}) {
  const { job } = detail;
  const [saved, setSaved] = useState(job.saved);
  const [dismissed, setDismissed] = useState(detail.dismissed);
  const e = eligibilityLabel[job.eligibility];

  const toggleSave = () => {
    const next = !saved;
    const store = (value: boolean) => {
      setSaved(value);
      saveJob(job.id, value).catch(() => {
        setSaved(!value);
        toast.error("That did not save. Try again.");
      });
    };
    store(next);
    // Saving a dismissed job puts it back on Today.
    if (next) setDismissed(false);
    toast(next ? "Saved." : "Removed from saved.", { action: { label: "Undo", onClick: () => store(!next) } });
  };

  /** Puts it back on Today as it was, or as seen when he comes back to it later. */
  const restore = (previous: BeforeDismiss, done: string) => {
    setDismissed(false);
    dismissJob(job.id, previous)
      .then(() => done && toast(done))
      .catch(() => {
        setDismissed(true);
        toast.error("That did not undo. Try again.");
      });
  };

  const dismiss = () => {
    setDismissed(true);
    dismissJob(job.id)
      .then((previous) =>
        toast("Dismissed.", {
          action: { label: "Undo", onClick: () => previous && restore(previous, "") },
        }),
      )
      .catch(() => {
        setDismissed(false);
        toast.error("That did not dismiss. Try again.");
      });
  };

  return (
    <Page wide>
      <div className="mb-8 flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-heading text-3xl font-medium text-balance">{job.title}</h1>
          <p className="text-lg text-muted-foreground">
            {job.company}
            {job.newCompany && (
              <Badge variant="outline" className="ml-2 align-middle">
                New company
              </Badge>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button asChild size="lg">
            <Link href={`/tailor?job=${encodeURIComponent(job.id)}`}>
              <FileText data-icon="inline-start" />
              Tailor my CV
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href={job.url} target="_blank" rel="noreferrer">
              <ExternalLink data-icon="inline-start" />
              Open posting
            </a>
          </Button>
          {/* Save and Dismiss wrap as one group, never one icon alone on a line. */}
          <div className="flex items-center gap-2">
            {job.stage ? (
              <Button asChild size="lg" variant="ghost">
                <Link href="/tracker">
                  <SquareKanban data-icon="inline-start" />
                  {stageLabel[job.stage]} in tracker
                </Link>
              </Button>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="icon-lg"
                    variant="ghost"
                    aria-pressed={saved}
                    aria-label={saved ? "Saved. Remove from saved" : "Save job"}
                    onClick={toggleSave}
                  >
                    <Bookmark className={saved ? "fill-current" : undefined} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{saved ? "Remove from saved" : "Save job"}</TooltipContent>
              </Tooltip>
            )}
            {!job.stage && !dismissed && !detail.closed && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="icon-lg" variant="ghost" aria-label="Dismiss job" onClick={dismiss}>
                    <EyeOff />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Dismiss, hide it from Today</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
      </div>

      {(detail.closed || dismissed) && (
        <Alert className="mb-8">
          <TriangleAlert />
          <AlertTitle>{detail.closed ? "This posting has closed." : "You dismissed this job."}</AlertTitle>
          <AlertDescription>
            {detail.closed ? (
              "The company no longer lists it, so applying may not work. It stays here for your records."
            ) : (
              <>
                <p>It no longer shows on Today.</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-foreground"
                  onClick={() => restore({ status: "seen", at: null }, "Back on Today.")}
                >
                  Show on Today
                </Button>
              </>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Phones read facts, fit, the post, then history; from 1280 px the post fills the left column. */}
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_380px] xl:grid-rows-[auto_auto_1fr] xl:gap-x-14">
        <dl className="grid gap-5 xl:col-start-2 xl:row-start-1" aria-label="About this job">
          <Fact label="Match">
            <MatchBadge fit={job.fit} />
          </Fact>
          <Fact label="Where">
            <div className="flex flex-wrap items-center gap-2">
              <span>{job.where}</span>
              <Badge variant={e.tone}>{e.text}</Badge>
            </div>
            {detail.scopeEvidence && (
              <blockquote className="mt-2 border-l-2 pl-3 text-sm text-muted-foreground">
                &ldquo;{detail.scopeEvidence}&rdquo;
              </blockquote>
            )}
          </Fact>
          <Fact label="Pay">
            {payLine(job) ?? <span className="text-muted-foreground">Not listed</span>}
            {job.pay?.approx && (
              <p className="mt-1 text-sm text-muted-foreground">
                Dollars are approximate, converted with the European Central Bank&apos;s daily rate.
              </p>
            )}
          </Fact>
          <Fact label="Posted">{formatPosted(job.postedAt, now)}</Fact>
          <Fact label="Source">
            {job.sourceUrl && !job.direct ? (
              <>
                Found on{" "}
                <a href={job.sourceUrl} target="_blank" rel="noopener" className="underline underline-offset-4">
                  {job.source}
                </a>
              </>
            ) : (
              job.source
            )}
            {job.direct && <span className="text-muted-foreground">, direct from the company</span>}
            {detail.alsoSeenIn.length > 0 && (
              <p className="mt-1 text-sm text-muted-foreground">
                Also on{" "}
                {detail.alsoSeenIn.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 && ", "}
                    <a href={s.url} target="_blank" rel="noopener" className="underline underline-offset-4">
                      {s.label}
                    </a>
                  </span>
                ))}
              </p>
            )}
          </Fact>
        </dl>

        <div className="space-y-8 xl:col-start-2 xl:row-start-2">
          <section aria-labelledby="why-fits" className="space-y-3">
            <h2 id="why-fits" className="font-heading text-lg font-medium">
              Why it fits
            </h2>
            {job.reasons.length > 0 ? (
              <ul className="list-disc space-y-2 pl-5 marker:text-muted-foreground">
                {job.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">Not scored yet. It is scored in the next daily search.</p>
            )}
          </section>

          <section aria-labelledby="missing" className="space-y-3">
            <h2 id="missing" className="font-heading text-lg font-medium">
              You&apos;re missing
            </h2>
            {job.missing.length > 0 ? (
              <ul className="flex flex-wrap gap-2" aria-label="Skills you are missing">
                {job.missing.map((m) => (
                  <li key={m}>
                    <Badge variant="destructive">{m}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">
                {job.fit === null ? "Not scored yet." : "Nothing the post asks for is missing from your profile."}
              </p>
            )}
          </section>
        </div>

        <section aria-labelledby="post" className="min-w-0 xl:col-start-1 xl:row-span-3 xl:row-start-1">
          <h2 id="post" className="mb-5 font-heading text-xl font-medium">
            The job post
          </h2>
          {detail.descriptionHtml ? (
            <div
              className="job-post max-w-prose leading-relaxed"
              // Stored HTML is sanitized when fetched and again when this page loads (src/lib/sources/html.ts).
              dangerouslySetInnerHTML={{ __html: detail.descriptionHtml }}
            />
          ) : detail.descriptionText ? (
            <p className="max-w-prose leading-relaxed whitespace-pre-line">{detail.descriptionText}</p>
          ) : (
            <p className="text-muted-foreground">
              The source sent no description for this job. Open the posting to read it on the company&apos;s site.
            </p>
          )}
        </section>
        <section aria-labelledby="history" className="space-y-3 self-start xl:col-start-2 xl:row-start-3">
          <h2 id="history" className="font-heading text-lg font-medium">
            History
          </h2>
          <ol className="space-y-2.5">
            {detail.history.map((h, i) => (
              <li key={i} className="grid grid-cols-[8.5rem_1fr] gap-4 text-sm">
                <span className="text-muted-foreground">{h.at}</span>
                {h.href ? (
                  <Link href={h.href} className="underline underline-offset-4">
                    {h.text}
                  </Link>
                ) : (
                  <span>{h.text}</span>
                )}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </Page>
  );
}
