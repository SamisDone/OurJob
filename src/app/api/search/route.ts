import { withUser } from "@/lib/api";
import { searchCompanies } from "@/lib/companies/manage";
import { getFeed } from "@/lib/jobs/feed";
import { searchJobs } from "@/lib/jobs/search";
import { getPreferencesOrDraft, profileDb } from "@/lib/profile/service";

/**
 * GET ?q=: his jobs from Today that match, for the command palette. The same
 * jobs Today shows (fresh, eligible, not dismissed, not muted), best fit first.
 * Also the companies that match, which everyone can see on the Companies screen.
 */
export const GET = withUser(async (req, { user }) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 100);
  if (q.trim().length < 2) return { jobs: [], companies: [] };
  const { data: prefs } = await getPreferencesOrDraft(user.id);
  const [{ jobs }, companies] = await Promise.all([
    getFeed(profileDb(), user.id, prefs, new Date()),
    searchCompanies(profileDb(), q),
  ]);
  return { jobs: searchJobs(jobs, q), companies };
});
