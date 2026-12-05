"use client";

import { Info } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { DemoEvent } from "@/app/api/demo/tailor/route";
import { TailorPaste, TailorResultView, TailorWorking, type TailorResult } from "@/components/tailor/tailor-view";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { DemoExample } from "@/lib/demo/examples";

const STEP = { reading: 0, tailoring: 1, checking: 2 } as const;
const LIMIT_MS = 100_000;

const TITLE = "Demo";
const DESCRIPTION = (
  <>
    Tailor the CV of Nadia Chowdhury, a made-up backend engineer, to any job post. Sign in to tailor your own.
  </>
);

export type DemoMode =
  | { live: true; left: number }
  | { live: false; reason: "region" | "off" | "used"; message?: string };

/** Paste a post or open an example; the result uses the same screen as a signed-in tailoring. */
export function DemoWorkspace({
  examples,
  mode: initialMode,
  initialExample,
}: {
  examples: Pick<DemoExample, "id" | "post" | "result">[];
  mode: DemoMode;
  initialExample?: string;
}) {
  const [mode, setMode] = useState(initialMode);
  const [result, setResult] = useState<TailorResult | null>(
    () => examples.find((e) => e.id === initialExample)?.result ?? null,
  );
  const [step, setStep] = useState<0 | 1 | 2 | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [pasteKey, setPasteKey] = useState(0);

  const run = async (jd: string) => {
    setText(jd);
    setError(null);
    setStep(0);
    const limit = new AbortController();
    const timer = setTimeout(() => limit.abort(), LIMIT_MS);
    try {
      const res = await fetch("/api/demo/tailor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jd }),
        signal: limit.signal,
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        if (res.status === 429 || res.status === 403) {
          setMode({ live: false, reason: "used", message: body?.error });
        }
        throw new Error(body?.error ?? "The server did not answer. Try again.");
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const e = JSON.parse(line) as DemoEvent;
          if (e.type === "stage") setStep(STEP[e.stage]);
          if (e.type === "error") throw new Error(e.error);
          if (e.type === "done") {
            setMode(e.left > 0 ? { live: true, left: e.left } : { live: false, reason: "used" });
            setResult(e.result);
            setStep(null);
            window.scrollTo({ top: 0 });
            return;
          }
        }
      }
      throw new Error("The connection closed before the CV was ready. Try again.");
    } catch (e) {
      setError(
        limit.signal.aborted
          ? "Tailoring took too long and was stopped. Gemini is slow right now; open an example or try again in a minute."
          : e instanceof Error
            ? e.message
            : "Something went wrong. Try again.",
      );
      setStep(null);
    } finally {
      clearTimeout(timer);
    }
  };

  const openExample = (ex: (typeof examples)[number]) => {
    setResult(ex.result);
    window.scrollTo({ top: 0 });
  };

  if (step !== null) return <TailorWorking step={step} title={TITLE} description={DESCRIPTION} />;

  if (result) {
    return (
      <TailorResultView
        result={result}
        title={TITLE}
        cvLabel="Nadia's CV"
        fileName="nadia-chowdhury.tex"
        onNewPost={() => setResult(null)}
        above={
          <Alert className="mb-8">
            <Info />
            <AlertTitle>Nadia Chowdhury is not a real person</AlertTitle>
            <AlertDescription>
              Every line of this CV comes from her made-up profile; nothing was invented for the job. Sign in to do the
              same with your own CV.
            </AlertDescription>
            <AlertAction>
              <Button asChild size="sm" variant="outline">
                <Link href="/sign-in">Sign in</Link>
              </Button>
            </AlertAction>
          </Alert>
        }
      />
    );
  }

  const live = mode.live;
  return (
    <TailorPaste
      key={`${pasteKey}:${error ?? ""}`}
      initial={text}
      error={error}
      onSubmit={run}
      title={TITLE}
      description={DESCRIPTION}
      disabled={!live}
      submitLabel="Tailor Nadia's CV"
      above={
        <div className="mb-8 max-w-3xl space-y-6">
          {!live && (
            <Alert>
              <Info />
              <AlertTitle>{mode.reason === "region" ? "Examples only in your region" : "Examples only for now"}</AlertTitle>
              <AlertDescription>
                {mode.reason === "region"
                  ? "Google's free tier, which runs this demo, cannot be used in the EU, the EEA, Switzerland or the UK. The examples below are real results from the same pipeline."
                  : mode.reason === "off"
                    ? "Live runs are off on this deployment. The examples below are real results from the same pipeline."
                    : (mode.message ??
                      "Live runs are used up for today. The examples below are real results from the same pipeline.")}
              </AlertDescription>
            </Alert>
          )}
          <section aria-labelledby="examples">
            <h2 id="examples" className="font-heading text-xl font-medium">
              Open an example
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Made-up job posts, tailored to Nadia&apos;s CV by the same pipeline. Opening one uses no live run.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {examples.map((ex) => (
                <Button key={ex.id} variant="outline" onClick={() => openExample(ex)}>
                  {ex.result.job.title} at {ex.result.job.company}
                </Button>
              ))}
            </div>
          </section>
          {live && (
            <p className="text-sm text-muted-foreground">
              Or paste a real job post below. You have {mode.left} live {mode.left === 1 ? "run" : "runs"} left today.
              Only the post and Nadia&apos;s made-up profile are sent to Google.{" "}
              <button
                type="button"
                className="font-medium text-foreground underline underline-offset-4"
                onClick={() => {
                  setText(examples[0]?.post ?? "");
                  setPasteKey((k) => k + 1);
                }}
              >
                Fill in an example post
              </button>
            </p>
          )}
        </div>
      }
    />
  );
}
