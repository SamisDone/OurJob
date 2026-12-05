import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JobDetailView } from "@/components/jobs/job-detail-view";
import { NeedsProfile } from "@/components/shell/page-states";
import { requireUser } from "@/lib/auth/session";
import { getJobDetail } from "@/lib/jobs/detail";
import { getPreferencesOrDraft, profileDb } from "@/lib/profile/service";
import { currentProfileStatus } from "@/lib/profile/status";

export const metadata: Metadata = { title: "Job" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const status = await currentProfileStatus();
  if (status !== "confirmed") {
    return (
      <NeedsProfile
        title="Job"
        description="One job from your daily feed, with the full post and how it fits you."
        status={status}
      >
        Jobs are ranked against your confirmed profile, so the daily feed starts once you confirm it.
      </NeedsProfile>
    );
  }
  const user = await requireUser();
  const now = new Date();
  const { data: prefs } = await getPreferencesOrDraft(user.id);
  const detail = await getJobDetail(profileDb(), user.id, (await params).id, prefs, now);
  if (!detail) notFound();
  return <JobDetailView detail={detail} now={now} />;
}
