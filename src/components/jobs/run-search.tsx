"use client";

import { Play } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api, ClientApiError } from "@/lib/api-client";
import type { RunView } from "@/lib/pipeline/manual-run";
import { queryKeys } from "@/lib/query-keys";

/** What the server knows about "Run search now": set up here or not, and the newest run. */
export type RunControl = { enabled: boolean; run: RunView | null };

const POLL_MS = 4_000;

/**
 * Starts a search and follows it: polls GET /api/jobs/run every 4 seconds
 * while a run is open, and calls onFinished once when the run it saw going
 * closes. Without initial state (onboarding) it asks the server first.
 */
export function useRunSearch(
  initial: RunControl | null,
  onFinished?: (run: RunView) => void,
  /** False until it is needed (the command palette while closed): no request. */
  active = true,
) {
  const qc = useQueryClient();
  const key = queryKeys.pipeline.status;
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api<RunControl>("/api/jobs/run", { signal, cache: "no-store" }),
    initialData: initial ?? undefined,
    enabled: active,
    staleTime: POLL_MS,
    refetchInterval: (q) => (q.state.data?.run?.status === "running" ? POLL_MS : false),
  });
  const start = useMutation({
    mutationFn: () => api<{ run: RunView }>("/api/jobs/run", { method: "POST" }),
    onSuccess: ({ run }) => qc.setQueryData<RunControl>(key, (c) => ({ enabled: c?.enabled ?? true, run })),
    // Someone else's run may be going: show it.
    onError: (e) => {
      if (e instanceof ClientApiError && e.status === 409) void qc.invalidateQueries({ queryKey: key });
    },
  });

  const run = query.data?.run ?? null;
  const running = run?.status === "running";

  const finished = useRef(onFinished);
  const seen = useRef(run);
  useEffect(() => {
    finished.current = onFinished;
  });
  useEffect(() => {
    const before = seen.current;
    seen.current = run;
    if (before?.status === "running" && run?.id === before.id && run.status !== "running") finished.current?.(run);
  }, [run]);

  const error =
    start.error?.message ??
    (running && query.isRefetchError ? "Lost touch with the server. The search keeps going; reload to check." : null);

  return {
    enabled: !!query.data?.enabled,
    loaded: !!query.data || query.isError,
    run,
    running,
    starting: start.isPending,
    error,
    start: () => start.mutate(),
  };
}

/** The "Run search now" button: a spinner and "Searching" while a run is open. */
export function RunSearchButton({
  running,
  starting,
  onStart,
  label = "Run search now",
  variant = "outline",
}: {
  running: boolean;
  starting: boolean;
  onStart: () => void;
  label?: string;
  variant?: "outline" | "default";
}) {
  const busy = running || starting;
  return (
    <Button variant={variant} onClick={onStart} disabled={busy} aria-busy={busy}>
      {busy ? <Spinner data-icon="inline-start" aria-hidden /> : <Play data-icon="inline-start" />}
      {busy ? "Searching" : label}
    </Button>
  );
}
