import { and, eq, inArray, isNull } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/profile/store";
import { detectAtsFromUrl, type DetectedBoard } from "@/lib/sources/detect";
import type { NormalizedJob } from "@/lib/sources/types";
import { normalizeCompanyName } from "./dedupe";

/**
 * Apply-link resolution (docs/JOB_SOURCES.md section 1 and 6): a job board or
 * Hacker News post whose Apply link is on a supported ATS names that company's
 * own board. The board is added to tracking, unconfirmed, and the next daily
 * run fetches it like any other, so its postings arrive direct from the company
 * and dedupe then prefers them over the board's copy.
 */

export type Discovery = { board: DetectedBoard; company: string; via: "hn" | "board_apply_link" };

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * Whether a board slug plausibly belongs to the company: "novacredit" for Nova
 * Credit, "spruceid" for SpruceID. A shared board ("Pear-VC" posting for its
 * portfolio companies) does not, so it is not added under that company.
 */
export function slugMatchesCompany(slug: string, company: string): boolean {
  const s = squash(slug);
  const words = normalizeCompanyName(company).split(" ").filter(Boolean);
  const c = squash(words.join(""));
  if (!s || !c) return false;
  return s.includes(c) || c.includes(s) || (words[0]?.length >= 4 && s.includes(squash(words[0])));
}

/** The boards named by apply links, once each, in the order the jobs came. Tier 1 jobs are already direct. */
export function boardsInApplyLinks(jobs: NormalizedJob[]): Discovery[] {
  const out = new Map<string, Discovery>();
  for (const j of jobs) {
    if (j.tier === 1) continue;
    const board = detectAtsFromUrl(j.applyUrl);
    if (!board || !slugMatchesCompany(board.slug, j.companyName)) continue;
    const key = `${board.ats}:${board.slug.toLowerCase()}`;
    if (!out.has(key))
      out.set(key, {
        board,
        company: j.companyName.trim(),
        via: j.source === "hackernews" ? "hn" : "board_apply_link",
      });
  }
  return [...out.values()];
}

/**
 * Adds up to `limit` boards not tracked yet. A company already known by name
 * without a board gets this one; a company that already has another board is
 * left alone. Returns how many boards were added.
 */
export async function trackDiscoveredBoards(db: Db, found: Discovery[], limit: number): Promise<number> {
  if (!found.length || limit <= 0) return 0;
  const known = await db
    .select({ ats: schema.companies.atsType, slug: schema.companies.atsSlug })
    .from(schema.companies)
    .where(inArray(schema.companies.atsType, [...new Set(found.map((f) => f.board.ats))]));
  const tracked = new Set(known.map((k) => `${k.ats}:${(k.slug ?? "").toLowerCase()}`));
  let added = 0;
  for (const f of found) {
    if (added >= limit) break;
    if (tracked.has(`${f.board.ats}:${f.board.slug.toLowerCase()}`)) continue;
    const normalizedName = normalizeCompanyName(f.company);
    if (!normalizedName) continue;
    const [byName] = await db
      .select({ id: schema.companies.id, ats: schema.companies.atsType })
      .from(schema.companies)
      .where(eq(schema.companies.normalizedName, normalizedName));
    if (byName?.ats) continue;
    const board = { atsType: f.board.ats, atsSlug: f.board.slug, atsVerified: false };
    const rows = byName
      ? await db
          .update(schema.companies)
          .set(board)
          .where(and(eq(schema.companies.id, byName.id), isNull(schema.companies.atsType)))
          .returning({ id: schema.companies.id })
      : await db
          .insert(schema.companies)
          .values({ name: f.company, normalizedName, discoveredVia: f.via, ...board })
          .onConflictDoNothing()
          .returning({ id: schema.companies.id });
    if (rows.length) {
      added++;
      tracked.add(`${f.board.ats}:${f.board.slug.toLowerCase()}`);
    }
  }
  return added;
}
