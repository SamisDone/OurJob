import type { Metadata } from "next";
import { TodayEmpty, TodayLoadError, TodayView } from "@/components/jobs/today-view";
import { NeedsProfile } from "@/components/shell/page-states";
import { requireUser } from "@/lib/auth/session";
import type { RunControl } from "@/components/jobs/run-search";
import { getFeed } from "@/lib/jobs/feed";
import { dispatchConfig, latestRun } from "@/lib/pipeline/manual-run";
import { getPreferencesOrDraft, profileDb } from "@/lib/profile/service";
import { isOwnerEmail } from "@/lib/auth/allowlist";
import { currentProfileStatus } from "@/lib/profile/status";

export const metadata: Metadata = { title: "Today" };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const status = await currentProfileStatus();
  if (status !== "confirmed") {
    return (
      <NeedsProfile
        title="Today"
        description="Fresh remote jobs from the last 7 days, ranked by how well they fit you."
        status={status}
      >
        Jobs are ranked against your confirmed profile, so the daily feed starts once you confirm it.
      </NeedsProfile>
    );
  }
  const user = await requireUser();
  const now = new Date();
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, 100) ?? "";
  let timeZone = "Asia/Dhaka";
  let feed: Awaited<ReturnType<typeof getFeed>>;
  let runControl: RunControl;
  try {
    const { data: prefs } = await getPreferencesOrDraft(user.id);
    timeZone = prefs.timezone || timeZone;
    feed = await getFeed(profileDb(), user.id, prefs, now);
    runControl = { enabled: !!dispatchConfig() && isOwnerEmail(user.email), run: await latestRun(profileDb(), user.id, now) };
  } catch (e) {
    console.error("[today] the feed did not load:", e instanceof Error ? e.message : "unknown");
    return <TodayLoadError />;
  }
  if (!feed.run || !feed.jobs.length) return <TodayEmpty run={feed.run} timeZone={timeZone} runControl={runControl} />;
  // A new run remounts the view, so its jobs come from the new feed.
  return (
    <TodayView
      // A new run, or a new ?q= from the command palette, starts the view fresh.
      key={`${feed.run.finishedAt}:${q}`}
      jobs={feed.jobs}
      run={feed.run}
      now={now}
      timeZone={timeZone}
      runControl={runControl}
      initialQuery={q}
    />
  );
}
