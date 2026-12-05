"use client";

import { useEffect, useRef } from "react";
import type { FeedJob } from "@/lib/jobs/view";

export type TodayKeyActions = {
  /** The job the sheet shows, if any. */
  openId: string | null;
  jobs: FeedJob[];
  open: (job: FeedJob) => void;
  tailor: (job: FeedJob) => void;
  openPosting: (job: FeedJob) => void;
  toggleSave: (job: FeedJob) => void;
  dismiss: (job: FeedJob) => void;
  focusFilter: () => void;
};

/** The title buttons in the order the table shows them (it sorts on its own). */
const titleButtons = () => [...document.querySelectorAll<HTMLButtonElement>("button[data-job-id]")];

/** Typing in a field, or a menu, listbox or another dialog has the keys. */
function keysBelongElsewhere(e: KeyboardEvent, sheetOpen: boolean): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return true;
  const t = e.target as HTMLElement | null;
  if (t?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return true;
  if (t?.closest("[role='menu'], [role='listbox'], [role='alertdialog']")) return true;
  // With no job open, any open dialog (the command palette, a confirm) is something else's.
  if (!sheetOpen && document.querySelector("[role='dialog']")) return true;
  return false;
}

/**
 * Today's keys (DESIGN.md 5.3): j and k move, Enter opens (the focused title
 * is a button), t tailor, o open posting, s save, d dismiss, / filter. With a
 * job open, j and k show the next or previous job in the sheet; t, o, s and d
 * act on the open job, or else on the focused title.
 */
export function useTodayKeys(actions: TodayKeyActions) {
  const ref = useRef(actions);
  useEffect(() => {
    ref.current = actions;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = ref.current;
      if (keysBelongElsewhere(e, !!a.openId)) return;
      const byId = (id: string | null | undefined) => (id ? a.jobs.find((j) => j.id === id) : undefined);
      const buttons = titleButtons();
      const focusedId = (document.activeElement as HTMLElement | null)?.dataset?.jobId;
      const current = byId(a.openId) ?? byId(focusedId);

      if (e.key === "j" || e.key === "k") {
        if (!buttons.length) return;
        e.preventDefault();
        const at = buttons.findIndex((b) => b.dataset.jobId === (a.openId ?? focusedId));
        const next = at === -1 ? 0 : Math.min(buttons.length - 1, Math.max(0, at + (e.key === "j" ? 1 : -1)));
        const target = buttons[next];
        if (a.openId) {
          const job = byId(target.dataset.jobId);
          if (job) a.open(job);
        } else {
          target.focus();
          target.scrollIntoView({ block: "nearest" });
        }
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        a.focusFilter();
        return;
      }
      if (!current) return;
      const act = { t: a.tailor, o: a.openPosting, s: a.toggleSave, d: a.dismiss }[e.key];
      if (!act) return;
      e.preventDefault();
      act(current);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
