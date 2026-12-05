"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { TailorEvent } from "@/app/api/tailor/route";

const STEP = { reading: 0, tailoring: 1, checking: 2 } as const;

/** A little past the server's 90 s deadline, so the server's own message usually arrives first. */
export const CLIENT_LIMIT_MS = 100_000;

/** What POST /api/tailor takes: a new post, or "Tailor again" on a saved CV. */
export type TailorBody =
  | { jd: string; jobId?: string | null }
  | { from: string; options?: { pages: 1 | 2; tone: "concise" | "detailed"; emphasis?: string } };

/**
 * Runs one tailoring: the three named steps as the server reports them, then
 * the saved tailoring's page. The request streams one JSON line per stage.
 */
export function useTailorRun() {
  const router = useRouter();
  const [step, setStep] = useState<0 | 1 | 2 | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (body: TailorBody) => {
    setError(null);
    setStep(0);
    // The server gives up at 90 s; if no answer arrives by 100 s (a killed function, a dropped connection), stop here too.
    const limit = new AbortController();
    const timer = setTimeout(() => limit.abort(), CLIENT_LIMIT_MS);
    try {
      const res = await fetch("/api/tailor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: limit.signal,
      });
      if (!res.ok || !res.body) {
        const answer = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(answer?.error ?? "The server did not answer. Try again.");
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
          const e = JSON.parse(line) as TailorEvent;
          if (e.type === "stage") setStep(STEP[e.stage]);
          if (e.type === "error") throw new Error(e.error);
          if (e.type === "done") {
            router.push(`/tailor/${e.id}`);
            return;
          }
        }
      }
      throw new Error("The connection closed before the CV was ready. Try again.");
    } catch (e) {
      setError(
        limit.signal.aborted
          ? "Tailoring took too long and was stopped. Gemini is slow right now; try again in a minute."
          : e instanceof Error
            ? e.message
            : "Something went wrong. Try again.",
      );
      setStep(null);
    } finally {
      clearTimeout(timer);
    }
  };

  return { step, error, run, clearError: () => setError(null) };
}
