import { exportUserData } from "@/lib/account/export";
import { ApiError, limitPerHour, withUser } from "@/lib/api";
import { profileDb } from "@/lib/profile/service";

/** GET: everything stored about him as one JSON file to download. */
export const GET = withUser(async (_req, { user }) => {
  limitPerHour(user.id, "account-export", 10);
  const now = new Date();
  const data = await exportUserData(profileDb(), user.id, now);
  if (!data) throw new ApiError(404, "This account no longer exists.");
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="ourjob-export-${now.toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
});
