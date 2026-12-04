import { z } from "zod";
import { ApiError, withUser } from "@/lib/api";
import { deleteUser } from "@/lib/auth/users";

/**
 * DELETE { confirm: "delete" }: deletes his account and everything stored
 * about him (lib/auth/users.ts). The client signs him out afterwards.
 */
export const DELETE = withUser(async (req, { user }) => {
  const body = z.object({ confirm: z.string() }).safeParse(await req.json().catch(() => null));
  if (!body.success || body.data.confirm !== "delete") throw new ApiError(400, "Confirm the deletion first.");
  await deleteUser(user.id);
  return { deleted: true };
});
