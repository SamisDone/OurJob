"use client";

import { ChevronDown, CircleAlert, RotateCw, Copy, Download, ExternalLink, FilePlus2, Pencil } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { CvPreview } from "@/components/cv/cv-preview";
import { Page, PageHeader, PageSection } from "@/components/shell/page-states";
import { TaskSteps } from "@/components/task-steps";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { CvDocument } from "@/lib/cv/document";
import { ChangesList, type CvChange } from "./changes-list";
import { LatexView } from "./latex-view";
import { MarkedPost, type Mark } from "./marked-post";
import { ScoreCard, type ScorePart } from "./score-card";
import { BulletEditor, HaveThisSheet, RetailorDialog, type EditableGroup, type Place, type RetailorChoice } from "./tailor-actions";
import { useTailorRun } from "./use-tailor-run";

const DESCRIPTION = "Paste a job post and get your CV rewritten for it, ready to open in Overleaf.";

export type TailorResult = {
  job: { title: string; company: string; text: string };
  marks: Mark[];
  cv: CvDocument;
  latex: string;
  changes: CvChange[];
  score: number;
  master: number;
  parts: ScorePart[];
  matched: string[];
  missing: string[];
  /** Left out or removed for accuracy, with why. */
  removed?: { where: string; text: string; reason: string }[];
  /** A saved CV (not the demo): what tailoring again, "I have this" and editing bullets need. */
  saved?: {
    id: string;
    bullets: EditableGroup[];
    /** His roles and projects now, for "I have this". */
    places: Place[];
    ignored: string[];
    options: RetailorChoice;
  };
};

/** Before tailoring: one text area for the job post and one button. */
export function TailorPaste({
  onSubmit,
  initial = "",
  error,
  below,
  above,
  title = "Tailor",
  description = DESCRIPTION,
  disabled = false,
  submitLabel = "Tailor my CV",
}: {
  onSubmit: (text: string) => void;
  submitLabel?: string;
  initial?: string;
  /** Why the last attempt failed, in words to show as they are. */
  error?: string | null;
  /** Shown under the card: his recent tailorings. */
  below?: ReactNode;
  /** Shown above the card: a missing key, the demo's examples. */
  above?: ReactNode;
  title?: string;
  description?: ReactNode;
  /** The button stays off (no key yet, or the demo's limit is reached). */
  disabled?: boolean;
}) {
  const [text, setText] = useState(initial);
  const ready = text.trim().length > 0 && !disabled;
  return (
    <Page>
      <PageHeader title={title} description={description} />
      {above}
      <PageSection
        id="job-post-h"
        title={<label htmlFor="job-post">Job post</label>}
        region={false}
        description="Paste the full job post. Messy text from a select-all is fine."
        className="max-w-3xl"
      >
        <div className="space-y-4">
          {error && (
            <Alert variant="destructive" role="alert">
              <CircleAlert />
              <AlertTitle>The CV was not tailored.</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
              {ready && (
                <AlertAction>
                  <Button size="sm" variant="outline" onClick={() => onSubmit(text)}>
                    <RotateCw data-icon="inline-start" />
                    Try again
                  </Button>
                </AlertAction>
              )}
            </Alert>
          )}
          <Textarea
            id="job-post"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && ready) onSubmit(text);
            }}
            placeholder="Senior Backend Engineer at Lumen Labs..."
            className="min-h-80 text-base md:text-base"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            <Kbd>Ctrl</Kbd> + <Kbd>Enter</Kbd> to tailor
          </p>
          <Button size="lg" disabled={!ready} onClick={() => onSubmit(text)}>
            {submitLabel}
          </Button>
        </div>
      </PageSection>
      {below}
    </Page>
  );
}

/** The pipeline stages (onStage: reading, tailoring, checking), in his words. */
const steps = ["Reading the job", "Tailoring your CV", "Checking every fact against your profile"] as const;

/** While tailoring: the three named steps, and the result layout in skeletons. */
export function TailorWorking({
  step,
  title = "Tailor",
  description = DESCRIPTION,
}: {
  step: 0 | 1 | 2;
  title?: string;
  description?: ReactNode;
}) {
  return (
    <Page wide>
      <PageHeader title={title} description={description} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-4" aria-hidden>
          <Skeleton className="h-8 w-72" />
          <Skeleton className="aspect-[8.5/11] w-full max-w-[816px]" />
        </div>
        <PageSection
          id="working-h"
          title="Tailoring your CV"
          description="Usually under a minute. When Gemini is slow, a second model is asked as well and the first answer is used."
        >
          <TaskSteps steps={steps} current={step} />
        </PageSection>
      </div>
    </Page>
  );
}

/** After tailoring: the CV in tabs, the score, and the marked-up job post. */
/** Opens the LaTeX as a new Overleaf project: a form POST to /docs with encoded_snip (overleaf.com/devs, checked 2026-10-30). */
function useOverleaf(latex: string) {
  const form = useRef<HTMLFormElement>(null);
  const node = (
    <form ref={form} action="https://www.overleaf.com/docs" method="post" target="_blank" hidden>
      <input type="hidden" name="encoded_snip" value={encodeURIComponent(latex)} />
      <input type="hidden" name="engine" value="pdflatex" />
    </form>
  );
  const open = () => {
    form.current?.submit();
    toast("Opened in Overleaf in a new tab.");
  };
  return { node, open };
}

function download(latex: string, name: string) {
  const url = URL.createObjectURL(new Blob([latex], { type: "application/x-tex" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
  toast(`Downloaded ${name}.`);
}

export function TailorResultView({
  result,
  onNewPost,
  newPostHref,
  fileName = "resume.tex",
  title = "Tailor",
  cvLabel = "Your CV",
  above,
}: {
  result: TailorResult;
  /** "Your CV", or in the demo "Nadia's CV". */
  cvLabel?: string;
  onNewPost?: () => void;
  newPostHref?: string;
  fileName?: string;
  title?: string;
  /** Shown under the header: the demo says whose CV this is. */
  above?: ReactNode;
}) {
  const r = result;
  const overleaf = useOverleaf(r.latex);
  const tailor = useTailorRun();
  const [have, setHave] = useState<string | null>(null);
  const [ignored, setIgnored] = useState(r.saved?.ignored ?? []);
  const saved = r.saved;
  const again = (o: RetailorChoice) => saved && void tailor.run({ from: saved.id, options: o });
  const ignore = async (terms: string[], hide: boolean) => {
    if (!saved) return;
    const before = ignored;
    setIgnored(hide ? [...new Set([...ignored, ...terms])] : ignored.filter((t) => !terms.includes(t)));
    try {
      for (const term of terms) {
        const res = await fetch(`/api/tailor/${saved.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ op: "ignoreGap", term, ignored: hide }),
        });
        if (!res.ok) throw new Error();
      }
    } catch {
      setIgnored(before);
      toast("That was not saved. Try again.");
    }
  };
  const working = (
    <>
      for <span className="font-medium text-foreground">{r.job.title}</span> at{" "}
      <span className="font-medium text-foreground">{r.job.company}</span>
    </>
  );
  if (tailor.step !== null) {
    return <TailorWorking step={tailor.step} title={title} description={<>Tailoring your CV again {working}.</>} />;
  }
  const newPost = (children: ReactNode, props: { variant: "ghost"; size?: "sm" }) =>
    newPostHref ? (
      <Button asChild {...props}>
        <Link href={newPostHref}>{children}</Link>
      </Button>
    ) : (
      <Button {...props} onClick={onNewPost}>
        {children}
      </Button>
    );
  return (
    <Page wide>
      <PageHeader
        title={title}
        description={
          <>
            {cvLabel} for <span className="font-medium text-foreground">{r.job.title}</span> at{" "}
            <span className="font-medium text-foreground">{r.job.company}</span>, ready to open in Overleaf.
          </>
        }
        actions={
          <>
            {newPost(
              <>
                <FilePlus2 data-icon="inline-start" />
                New job post
              </>,
              { variant: "ghost" },
            )}
            {saved && <RetailorDialog current={saved.options} onRun={again} />}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  Export
                  <ChevronDown data-icon="inline-end" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={async () => {
                    await navigator.clipboard.writeText(r.latex);
                    toast("Copied the LaTeX.");
                  }}
                >
                  <Copy />
                  Copy LaTeX
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => download(r.latex, fileName)}>
                  <Download />
                  Download .tex
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {overleaf.node}
            <Button onClick={overleaf.open}>
              <ExternalLink data-icon="inline-start" />
              Open in Overleaf
            </Button>
          </>
        }
      />

      {above}
      {tailor.error && (
        <Alert variant="destructive" role="alert" className="mb-8">
          <CircleAlert />
          <AlertTitle>The CV was not tailored again.</AlertTitle>
          <AlertDescription>{tailor.error}</AlertDescription>
          <AlertAction>
            <Button size="sm" variant="outline" onClick={tailor.clearError}>
              Dismiss
            </Button>
          </AlertAction>
        </Alert>
      )}
      {/* Phones: score, CV, job post. Wide screens: CV on the left, score and job post on the right. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-12 xl:grid-cols-[minmax(0,1fr)_400px] xl:grid-rows-[auto_1fr]">
        <div className="xl:col-start-2 xl:row-start-1">
          <div className="space-y-6">
            <ScoreCard
              score={r.score}
              master={r.master}
              parts={r.parts}
              matched={r.matched}
              missing={r.missing}
              ignored={ignored}
              onHave={saved ? setHave : undefined}
              onIgnore={saved ? (terms, hide) => void ignore(terms, hide) : undefined}
            />
            {r.removed && r.removed.length > 0 && (
              <Alert variant="warning">
                <CircleAlert />
                <AlertTitle>Left out of this CV</AlertTitle>
                <AlertDescription>
                  <ul className="mt-1 space-y-2">
                    {r.removed.map((x, i) => (
                      <li key={i}>
                        <span className="font-medium">{x.where}:</span> {x.text}{" "}
                        <span className="text-muted-foreground">({x.reason})</span>
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
          </div>
        </div>
        <Tabs defaultValue="preview" className="min-w-0 gap-4 xl:col-start-1 xl:row-span-2 xl:row-start-1">
          <TabsList>
            <TabsTrigger value="preview">Preview</TabsTrigger>
            <TabsTrigger value="latex">LaTeX</TabsTrigger>
            <TabsTrigger value="changes">
              Changes <span className="text-muted-foreground">{r.changes.length}</span>
            </TabsTrigger>
            {saved && <TabsTrigger value="edit">Edit</TabsTrigger>}
          </TabsList>
          <TabsContent value="preview">
            <CvPreview doc={r.cv} />
          </TabsContent>
          <TabsContent value="latex">
            <LatexView code={r.latex} />
          </TabsContent>
          <TabsContent value="changes">
            <ChangesList changes={r.changes} />
          </TabsContent>
          {saved && (
            <TabsContent value="edit">
              <BulletEditor tailoringId={saved.id} groups={saved.bullets} />
            </TabsContent>
          )}
        </Tabs>
        <div className="xl:col-start-2 xl:row-start-2">
          <PageSection
            id="post-h"
            title="Job post"
            description={
              <>
                <span className="mark-matched">Matched</span> and <span className="mark-missing">missing</span> words
                are highlighted.
              </>
            }
            action={newPost(
              <>
                <Pencil data-icon="inline-start" />
                New post
              </>,
              { variant: "ghost", size: "sm" },
            )}
          >
            <ScrollArea className="h-96 rounded-lg border" viewportLabel="Job post text">
              <div className="p-4">
                <MarkedPost text={r.job.text} marks={r.marks} />
              </div>
            </ScrollArea>
          </PageSection>
        </div>
      </div>
      {saved && (
        <HaveThisSheet
          term={have}
          places={saved.places}
          onOpenChange={(o) => !o && setHave(null)}
          onSaved={() => again(saved.options)}
        />
      )}
    </Page>
  );
}
