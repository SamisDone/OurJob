import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { profileDb, store } from "@/lib/profile/service";
import { Hydrate, serverQueryClient } from "@/lib/query/hydrate";
import type { ProfileVersionDto } from "@/lib/query/profile";
import { queryKeys } from "@/lib/query-keys";
import { ProfilePage } from "./profile-page";

export const metadata: Metadata = { title: "Profile" };

/**
 * The profile arrives with the page, so the first paint is the profile, not a
 * skeleton waiting for /api/profile. Same key and same JSON shape as
 * `useProfile`; a failed read is left to the client, which shows its error.
 */
export default async function Page() {
  const user = await requireUser();
  const qc = serverQueryClient();
  await qc.prefetchQuery({
    queryKey: queryKeys.profile.current,
    queryFn: async () =>
      JSON.parse(JSON.stringify(await store.getCurrentProfile(profileDb(), user.id))) as ProfileVersionDto | null,
  });
  return (
    <Hydrate client={qc}>
      <ProfilePage />
    </Hydrate>
  );
}
