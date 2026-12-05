import { z } from "zod";
import { withUser } from "@/lib/api";
import { requireOwner, siteDeps } from "@/lib/companies/api";
import { guessCompanyName } from "@/lib/companies/manage";
import { detectBoardForSite } from "@/lib/companies/site-detect";
import { ATS_NAME, boardPageUrl, detectAtsFromUrl } from "@/lib/sources/detect";

export const maxDuration = 60;

const body = z.object({ url: z.string().trim().min(3).max(500) });

/**
 * POST { url }: finds the job board behind a careers page or website
 * (docs/JOB_SOURCES.md section 3), for the Add a company dialog. Nothing is saved.
 */
export const POST = withUser(async (req, { user }) => {
  requireOwner(user);
  const { url } = body.parse(await req.json());
  const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  const onBoard = !!detectAtsFromUrl(full);
  const guess = guessCompanyName(full, detectAtsFromUrl(full));
  const found = await detectBoardForSite(
    { name: guess, website: onBoard ? null : full, careersUrl: onBoard ? full : null },
    siteDeps(),
  );
  return {
    name: guessCompanyName(full, found?.board ?? null),
    website: onBoard ? null : full,
    careersUrl: onBoard ? full : null,
    found: found && {
      board: found.board,
      ats: ATS_NAME[found.board.ats],
      boardUrl: boardPageUrl(found.board),
      openRoles: found.openRoles,
      confirmed: found.verified,
    },
  };
});
