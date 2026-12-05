"use client";

import { Bookmark, EyeOff, ExternalLink, FileText, SquareKanban } from "lucide-react";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { eligibilityLabel, formatPosted, payLine, stageLabel, type FeedJob } from "@/lib/jobs/view";
import { MatchBadge } from "./match-badge";

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-[8.5rem_1fr] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** One job in a sheet on the right: labeled facts, then "Tailor my CV", "Open posting", save and dismiss. */
export function JobSheet({
  job,
  now,
  onOpenChange,
  onToggleSave,
  onDismiss,
  tailorHref,
}: {
  job: FeedJob | null;
  now: Date;
  onOpenChange: (open: boolean) => void;
  onToggleSave: (job: FeedJob) => void;
  onDismiss: (job: FeedJob) => void;
  tailorHref: (job: FeedJob) => string;
}) {
  const e = job ? eligibilityLabel[job.eligibility] : null;
  const primary = useRef<HTMLAnchorElement>(null);
  return (
    <Sheet open={job !== null} onOpenChange={onOpenChange}>
      <SheetContent
        className="w-full gap-0 data-[side=right]:sm:max-w-xl"
        // Focus the primary action, not the first icon button.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          primary.current?.focus();
        }}
      >
        {job && e && (
          <>
            <SheetHeader className="gap-1.5 border-b p-6 pr-12">
              <SheetTitle className="text-xl leading-snug">{job.title}</SheetTitle>
              <SheetDescription className="text-base">
                {job.company}
                {job.newCompany && (
                  <Badge variant="outline" className="ml-2 align-middle">
                    New company
                  </Badge>
                )}
              </SheetDescription>
              <Link
                href={`/jobs/${job.id}`}
                className="w-fit text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                Read the full post
              </Link>
            </SheetHeader>

            {/* Focusable, so keys can scroll it when nothing inside takes focus (WCAG 2.1.1). */}
            <div
              tabIndex={0}
              role="region"
              aria-label="Job details"
              className="flex-1 overflow-y-auto p-6 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <dl className="grid gap-5 text-base">
                <Fact label="Match">
                  <MatchBadge fit={job.fit} />
                </Fact>
                <Fact label="Where">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{job.where}</span>
                    <Badge variant={e.tone}>{e.text}</Badge>
                  </div>
                  {job.eligibilityNote && <p className="mt-1.5 text-sm text-muted-foreground">{job.eligibilityNote}</p>}
                </Fact>
                <Fact label="Pay">{payLine(job) ?? <span className="text-muted-foreground">Not listed</span>}</Fact>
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
                </Fact>
              </dl>

              <Separator className="my-6" />

              <section aria-labelledby="why-fits" className="space-y-3">
                <h3 id="why-fits" className="font-medium">
                  Why it fits
                </h3>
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

              <section aria-labelledby="missing" className="mt-6 space-y-3">
                <h3 id="missing" className="font-medium">
                  You&apos;re missing
                </h3>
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

            <SheetFooter className="flex-row flex-wrap gap-2 border-t p-6">
              <Button asChild size="lg">
                <Link href={tailorHref(job)} ref={primary}>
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
              {job.stage ? (
                <Button asChild size="lg" variant="ghost" className="ml-auto">
                  <Link href="/tracker">
                    <SquareKanban data-icon="inline-start" />
                    {stageLabel[job.stage]} in tracker
                  </Link>
                </Button>
              ) : (
                <div className="ml-auto flex gap-1">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="icon-lg"
                        variant="ghost"
                        aria-pressed={job.saved}
                        aria-label={job.saved ? "Saved. Remove from saved" : "Save job"}
                        aria-keyshortcuts="s"
                        onClick={() => onToggleSave(job)}
                      >
                        <Bookmark className={job.saved ? "fill-current" : undefined} />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{job.saved ? "Remove from saved" : "Save job"}</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="icon-lg"
                        variant="ghost"
                        aria-label="Dismiss job"
                        aria-keyshortcuts="d"
                        onClick={() => onDismiss(job)}
                      >
                        <EyeOff />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Dismiss, hide it from Today</TooltipContent>
                  </Tooltip>
                </div>
              )}
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
