import { z } from "zod";
import { ApiError, withUser } from "@/lib/api";
import { companyCall, requireOwner, siteDeps } from "@/lib/companies/api";
import { addCompany } from "@/lib/companies/manage";
import { profileDb } from "@/lib/profile/service";

const ATS = ["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "recruitee"] as const;
const body = z.object({
  name: z.string().trim().min(1).max(120),
  website: z.string().url().max(500).nullable(),
  careersUrl: z.string().url().max(500).nullable(),
  board: z.union([
    z.object({ ats: z.enum(ATS), slug: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/) }),
    // A careers page with JobPosting data: the page's address is its slug.
    z.object({ ats: z.literal("careers-jsonld"), slug: z.string().url().max(500).startsWith("http") }),
  ]),
});

/** POST: tracks a company on the board the dialog found, after checking the board still answers. */
export const POST = withUser(async (req, { user }) => {
  requireOwner(user);
  const input = body.parse(await req.json());
  if ((await siteDeps().probeBoard(input.board)) === null)
    throw new ApiError(422, "That job board did not answer. Check the address and try again.");
  return companyCall(() => addCompany(profileDb(), input));
});
