import { NextResponse } from "next/server";
import { ApiError, withUser } from "@/lib/api";
import { formatClock } from "@/lib/jobs/view";
import { dispatchConfig, latestRun, RunStartError, startManualRun } from "@/lib/pipeline/manual-run";
import { getPreferencesOrDraft, profileDb } from "@/lib/profile/service";

/** GET: whether "Run search now" is set up here, and the newest run with its progress. */
export const GET = withUser(async (_req, { user }) => ({
  enabled: !!dispatchConfig(),
  run: await latestRun(profileDb(), user.id, new Date()),
}));

/** POST: starts the daily search on GitHub Actions. */
export const POST = withUser(async (_req, { user }) => {
  const cfg = dispatchConfig();
  if (!cfg) throw new ApiError(404, "Run search now is not set up on this deployment.");
  try {
    return { run: await startManualRun(profileDb(), user.id, cfg, new Date()) };
  } catch (e) {
    if (!(e instanceof RunStartError)) throw e;
    let message = e.message;
    if (e.retryAt) {
      const { data: prefs } = await getPreferencesOrDraft(user.id);
      message = `${message} You can run it again at ${formatClock(e.retryAt.toISOString(), prefs.timezone || "Asia/Dhaka")}.`;
    }
    return NextResponse.json({ error: message }, { status: e.status });
  }
});
