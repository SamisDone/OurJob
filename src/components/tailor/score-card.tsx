import { ArrowUp, ChevronDown, EyeOff, Plus } from "lucide-react";
import { PageSection } from "@/components/shell/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";

export type ScorePart = { id: string; label: string; points: number; max: number; detail: string };

/**
 * The estimated ATS score: the number against the master CV, a progress bar
 * for each part of the score, and the matched and missing keywords.
 */
export function ScoreCard({
  score,
  master,
  parts,
  matched,
  missing,
  ignored = [],
  onHave,
  onIgnore,
}: {
  score: number;
  master: number;
  parts: ScorePart[];
  matched: string[];
  missing: string[];
  /** Missing keywords he hid with "Not for this job". */
  ignored?: string[];
  /** A saved CV: each missing keyword opens a menu with "I have this" and "Not for this job". */
  onHave?: (term: string) => void;
  onIgnore?: (terms: string[], ignored: boolean) => void;
}) {
  const hidden = missing.filter((k) => ignored.includes(k));
  const shown = missing.filter((k) => !ignored.includes(k));
  return (
    <PageSection
      id="score-h"
      title="Estimated ATS match"
      description="An estimate of how a resume screener would rate this CV for the job."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex items-end gap-3">
            <span className="font-heading text-5xl leading-none font-medium">{score}</span>
            <span className="pb-1 text-muted-foreground">out of 100</span>
            {score > master && (
              <Badge variant="success" className="mb-1.5">
                <ArrowUp data-icon="inline-start" aria-hidden />
                <span className="sr-only">up </span>
                {score - master}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Your full CV, with everything in your profile, scores {master} for this job.{" "}
            {score === master
              ? "Tailoring cannot add keywords you do not have, and your full CV already has every one this job asks for that your profile proves. It gains only by moving keywords into bullets and matching the job title; here those were already in place."
              : score < master
                ? "This one-page version leaves out some lines that mention the job's keywords; your full CV keeps them all."
                : "Tailoring moved the job's keywords into your bullets and matched the job title."}
          </p>
        </div>

        <ul className="space-y-4" aria-label="Score breakdown">
          {parts.map((p) => (
            <li key={p.id} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium">{p.label}</span>
                <span className="text-muted-foreground">
                  {formatPoints(p.points)} / {p.max}
                </span>
              </div>
              <Progress
                value={(p.points / p.max) * 100}
                aria-label={`${p.label}, ${formatPoints(p.points)} of ${p.max}`}
              />
              <p className="text-sm text-muted-foreground">{p.detail}</p>
            </li>
          ))}
        </ul>

        <Separator />

        <div className="space-y-3">
          <h3 className="text-sm font-medium">
            Matched <span className="text-muted-foreground">{matched.length}</span>
          </h3>
          <ul className="flex flex-wrap gap-1.5" aria-label="Matched keywords">
            {matched.map((k) => (
              <li key={k}>
                <Badge variant="success">{k}</Badge>
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-3">
          <h3 className="text-sm font-medium">
            Missing <span className="text-muted-foreground">{shown.length}</span>
          </h3>
          {shown.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Missing keywords">
              {shown.map((k) => (
                <li key={k}>
                  {onHave && onIgnore ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Badge asChild variant="destructive" className="h-7 cursor-pointer pr-1.5 pointer-coarse:h-9">
                          <button type="button" aria-label={`${k}: missing. Options`}>
                            {k}
                            <ChevronDown data-icon="inline-end" aria-hidden />
                          </button>
                        </Badge>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="min-w-44">
                        <DropdownMenuItem onSelect={() => onHave(k)}>
                          <Plus />I have this
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onIgnore([k], true)}>
                          <EyeOff />
                          Not for this job
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <Badge variant="destructive">{k}</Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-muted-foreground">
            {onHave
              ? "Missing words stay out of your CV unless your profile shows you have them. If you do have one, add where you used it."
              : "Missing words stay out of your CV unless your profile shows you have them."}
          </p>
          {hidden.length > 0 && onIgnore && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span>
                Hidden for this job: {hidden.join(", ")}.
              </span>
              <Button variant="link" size="sm" className="h-auto p-0" onClick={() => onIgnore(hidden, false)}>
                Show {hidden.length === 1 ? "it" : "them"} again
              </Button>
            </div>
          )}
        </div>
      </div>
    </PageSection>
  );
}

const formatPoints = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
