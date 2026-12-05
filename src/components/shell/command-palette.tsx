"use client";

import { useQuery } from "@tanstack/react-query";
import { Briefcase, Building2, FileText, LogOut, Play, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useRunSearch } from "@/components/jobs/run-search";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api-client";
import type { CompanyHit } from "@/lib/companies/manage";
import type { JobHit } from "@/lib/jobs/search";
import { queryKeys } from "@/lib/query-keys";
import { primaryNav, secondaryNav } from "./nav";

/** Typing pauses this long before his jobs are searched. */
const DEBOUNCE_MS = 250;

/**
 * Ctrl/Cmd + K. Jump to pages, run actions ("Tailor CV", "Run search now",
 * "Sign out"), find a job in his feed by role or company, and find a company
 * on the Companies screen.
 */
export function CommandPalette({
  open,
  onOpenChange,
  onSignOut,
  signedIn = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSignOut?: () => void;
  /** Job and company search and "Run search now" need his session; the previews have none. */
  signedIn?: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  const searching = signedIn && open && q.length >= 2;
  const jobs = useQuery({
    queryKey: queryKeys.job.search(q),
    queryFn: ({ signal }) =>
      api<{ jobs: JobHit[]; companies: CompanyHit[] }>(`/api/search?q=${encodeURIComponent(q)}`, { signal }),
    enabled: searching,
    staleTime: 30_000,
  });
  const typed = text.trim();
  // Results of the last search while the next one waits, never with an empty box.
  const hits = searching && typed.length >= 2 ? (jobs.data?.jobs ?? []) : [];
  const companyHits = searching && typed.length >= 2 ? (jobs.data?.companies ?? []) : [];
  const waiting = signedIn && typed.length >= 2 && (typed !== q || jobs.isFetching);

  // Asks whether "Run search now" is set up only while the palette is open.
  const run = useRunSearch(null, undefined, signedIn && open);
  const lastError = useRef<string | null>(null);
  useEffect(() => {
    if (run.error && run.error !== lastError.current) toast(run.error);
    lastError.current = run.error;
  }, [run.error]);
  // Said once the server has started it, not when he presses it (it may refuse: one run at a time).
  const wasStarting = useRef(false);
  useEffect(() => {
    if (wasStarting.current && !run.starting && run.running)
      toast("Search started. Today shows the new jobs when it finishes.");
    wasStarting.current = run.starting;
  }, [run.starting, run.running]);

  const go = (fn?: () => void) => {
    onOpenChange(false);
    setText("");
    setQ("");
    fn?.();
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setText("");
          setQ("");
        }
        onOpenChange(o);
      }}
      title="Command palette"
      description="Jump to a page, run an action, or find a job or a company"
    >
      <Command loop>
        <CommandInput
          placeholder={signedIn ? "Jump to a page, or find a job or a company" : "Jump to a page or run an action"}
          value={text}
          onValueChange={setText}
        />
        {/* Outside the listbox, which may hold only options and groups. */}
        {waiting && hits.length === 0 && companyHits.length === 0 && (
          <div role="status" className="flex items-center gap-2 px-4 pt-3 text-sm text-muted-foreground">
            <Spinner aria-hidden />
            Searching your jobs and companies
          </div>
        )}
        <CommandList>
          {!waiting && (
            <CommandEmpty>
              {signedIn ? "No page, action, job or company matches." : "Nothing matches. Try a page name."}
            </CommandEmpty>
          )}
          {hits.length > 0 && (
            <>
              <CommandGroup heading="Jobs in Today">
                {hits.map((j) => (
                  <CommandItem
                    key={j.id}
                    value={`job ${j.id} ${j.title} ${j.company}`}
                    // The server already matched these words; keep them listed for what he typed.
                    keywords={[text]}
                    onSelect={() => go(() => router.push(`/jobs/${j.id}`))}
                  >
                    <Briefcase />
                    <span className="min-w-0 flex-1 truncate">
                      {j.title} <span className="text-muted-foreground">at {j.company}</span>
                    </span>
                    {j.fit !== null && <span className="text-xs text-muted-foreground">Match {j.fit}</span>}
                  </CommandItem>
                ))}
                <CommandItem
                  value="show all matches on today"
                  keywords={[text]}
                  // What is in the box now, even if the search for it has not answered yet.
                  onSelect={() => go(() => router.push(`/today?q=${encodeURIComponent(typed)}`))}
                >
                  <Search />
                  Show all matches on Today
                </CommandItem>
              </CommandGroup>
              <CommandSeparator />
            </>
          )}
          {companyHits.length > 0 && (
            <>
              <CommandGroup heading="Companies">
                {companyHits.map((c) => (
                  <CommandItem
                    key={c.id}
                    value={`company ${c.id} ${c.name}`}
                    keywords={[text]}
                    onSelect={() => go(() => router.push(`/companies?q=${encodeURIComponent(c.name)}`))}
                  >
                    <Building2 />
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <span className="text-xs text-muted-foreground">{c.ats ?? "No job board"}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
              <CommandSeparator />
            </>
          )}
          <CommandGroup heading="Actions">
            <CommandItem onSelect={() => go(() => router.push("/tailor"))}>
              <FileText />
              Tailor CV
            </CommandItem>
            {run.enabled && (
              <CommandItem disabled={run.running || run.starting} onSelect={() => go(run.start)}>
                {run.running ? <Spinner aria-hidden /> : <Play />}
                {run.running ? "Searching for jobs now" : "Run search now"}
              </CommandItem>
            )}
            {onSignOut && (
              <CommandItem onSelect={() => go(onSignOut)}>
                <LogOut />
                Sign out
              </CommandItem>
            )}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Go to">
            {[...primaryNav, ...secondaryNav].map((item) => (
              <CommandItem key={item.href} value={`go ${item.label}`} onSelect={() => go(() => router.push(item.href))}>
                <item.icon />
                {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
