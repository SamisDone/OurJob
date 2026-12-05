"use client";

import { useEffect, useState } from "react";
import {
  CompaniesEmpty,
  CompaniesError,
  CompaniesSkeleton,
  CompaniesView,
} from "@/components/companies/companies-view";
import type { CompaniesApi } from "@/components/companies/add-company";
import { TodayEmpty, TodayError, TodaySkeleton, TodayView } from "@/components/jobs/today-view";
import { TrackerEmpty, TrackerError, TrackerSkeleton, TrackerView } from "@/components/jobs/tracker-board";
import { TailorPaste, TailorResultView, TailorWorking, type TailorResult } from "@/components/tailor/tailor-view";
import {
  findSampleMarks,
  sampleAts,
  sampleChanges,
  sampleCompanies,
  sampleCv,
  sampleFeed,
  sampleJd,
  sampleLatex,
  sampleNow,
  sampleRun,
  sampleTimeZone,
  sampleTracker,
} from "@/lib/design/sample";

/**
 * Dev-only previews of Today and Tailor with Nadia Chowdhury's fictional
 * data, inside the real shell. The real pages show real data only.
 */
export function TodayPreview({ state }: { state?: string }) {
  if (state === "loading") return <TodaySkeleton />;
  if (state === "empty") return <TodayEmpty run={sampleRun} timeZone={sampleTimeZone} />;
  if (state === "error") return <TodayError />;
  // "late": the last search finished two days before "now".
  const run = state === "late" ? { ...sampleRun, finishedAt: "2026-10-27T00:32:00Z" } : sampleRun;
  return (
    <TodayView
      jobs={sampleFeed}
      run={run}
      now={sampleNow}
      timeZone={sampleTimeZone}
      tailorHref={() => "/preview/tailor"}
      saveJob={async () => {}}
      dismissJob={async () => ({ status: "new", at: null })}
      runControl={{ enabled: true, run: null }}
    />
  );
}

export function TrackerPreview({ state }: { state?: string }) {
  if (state === "loading") return <TrackerSkeleton />;
  if (state === "empty") return <TrackerEmpty />;
  if (state === "error") return <TrackerError />;
  return (
    <TrackerView
      cards={sampleTracker}
      now={sampleNow}
      timeZone={sampleTimeZone}
      tailorHref={() => "/preview/tailor"}
      api={{ move: async (_id, _to, movedAt) => movedAt ?? new Date().toISOString(), saveNotes: async () => {} }}
    />
  );
}

/** The preview's add dialog finds a board for any address after a short wait; nothing is saved. */
const previewCompaniesApi: CompaniesApi = {
  detect: async (url) => {
    await new Promise((r) => setTimeout(r, 900));
    const host = url
      .replace(/^https?:\/\//, "")
      .split("/")[0]
      .replace(/^www\./, "");
    const label = host.split(".")[0] || "acme";
    return {
      name: label.charAt(0).toUpperCase() + label.slice(1),
      website: `https://${host}`,
      careersUrl: null,
      found: /none/.test(url)
        ? null
        : {
            board: { ats: "greenhouse", slug: label },
            ats: "Greenhouse",
            boardUrl: `https://jobs.example/${label}`,
            openRoles: 23,
            confirmed: !/probe/.test(url),
          },
    };
  },
  add: async () => ({ id: crypto.randomUUID(), added: true }),
  update: async () => {},
  remove: async () => {},
};

export function CompaniesPreview({ state }: { state?: string }) {
  if (state === "loading") return <CompaniesSkeleton />;
  if (state === "empty") return <CompaniesEmpty isOwner api={previewCompaniesApi} />;
  if (state === "error") return <CompaniesError />;
  return (
    <CompaniesView companies={sampleCompanies} isOwner={state !== "member"} now={sampleNow} api={previewCompaniesApi} />
  );
}

const result: TailorResult = {
  job: { title: sampleJd.title, company: sampleJd.company, text: sampleJd.text },
  marks: findSampleMarks(sampleJd.text, sampleJd.matched, sampleJd.missing),
  cv: sampleCv,
  latex: sampleLatex,
  changes: sampleChanges,
  score: sampleAts.tailored,
  master: sampleAts.master,
  parts: sampleAts.components,
  matched: sampleJd.matched,
  missing: sampleJd.missing,
};

export function TailorPreview({ state }: { state?: string }) {
  const [phase, setPhase] = useState<"paste" | "read" | "tailor" | "check" | "done">(
    state === "paste" ? "paste" : state === "working" ? "tailor" : "done",
  );
  // Walk through the three steps when tailoring from the paste screen.
  useEffect(() => {
    if (phase === "read") {
      const t = setTimeout(() => setPhase("tailor"), 1200);
      return () => clearTimeout(t);
    }
    if (phase === "tailor" && state !== "working") {
      const t = setTimeout(() => setPhase("check"), 1800);
      return () => clearTimeout(t);
    }
    if (phase === "check") {
      const t = setTimeout(() => setPhase("done"), 900);
      return () => clearTimeout(t);
    }
  }, [phase, state]);

  if (phase === "paste") return <TailorPaste onSubmit={() => setPhase("read")} />;
  if (phase !== "done") return <TailorWorking step={phase === "read" ? 0 : phase === "tailor" ? 1 : 2} />;
  return <TailorResultView result={result} onNewPost={() => setPhase("paste")} />;
}
