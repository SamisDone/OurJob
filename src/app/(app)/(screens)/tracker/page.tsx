import type { Metadata } from "next";
import { TrackerEmpty, TrackerLoadError, TrackerView } from "@/components/jobs/tracker-board";
import { NeedsProfile } from "@/components/shell/page-states";
import { requireUser } from "@/lib/auth/session";
import { getBoard } from "@/lib/jobs/tracker";
import { getPreferencesOrDraft, profileDb } from "@/lib/profile/service";
import { currentProfileStatus } from "@/lib/profile/status";

export const metadata: Metadata = { title: "Tracker" };

export default async function Page() {
  const status = await currentProfileStatus();
  if (status !== "confirmed") {
    return (
      <NeedsProfile title="Tracker" description="Jobs you saved and applied to, from first look to offer." status={status}>
        The tracker holds jobs you save and apply to, which starts once you confirm your profile.
      </NeedsProfile>
    );
  }
  const user = await requireUser();
  const now = new Date();
  let timeZone = "Asia/Dhaka";
  let cards: Awaited<ReturnType<typeof getBoard>>;
  try {
    const { data: prefs } = await getPreferencesOrDraft(user.id);
    timeZone = prefs.timezone || timeZone;
    cards = await getBoard(profileDb(), user.id, now);
  } catch (e) {
    console.error("[tracker] the board did not load:", e instanceof Error ? e.message : "unknown");
    return <TrackerLoadError />;
  }
  if (!cards.length) return <TrackerEmpty />;
  return <TrackerView cards={cards} now={now} timeZone={timeZone} />;
}
