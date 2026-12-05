import { eq, inArray, isNotNull } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { normalizeCompanyName } from "@/lib/pipeline/dedupe";
import type { Db } from "@/lib/profile/store";
import type { DirectoryCompany } from "./remoteintech";
import type { SiteBoard } from "./site-detect";

/**
 * Adds the remoteintech directory's companies to the companies table with the
 * board ATS detection finds (docs/JOB_SOURCES.md section 6, input 3). A company
 * already tracked on a board is left alone; one known by name only (from a job
 * board) gets the website, the careers URL and the board. A company already
 * imported without a board is detected again only with `redetect`.
 *
 * Only confirmed boards are kept: the daily run fetches every board, and a
 * stranger's board (a same-named company found by probing, or the buyer's
 * board on an acquired company's site) would show its jobs under this name.
 */

export type ImportStats = {
  inDirectory: number;
  /** Already on a board, or imported before and not detected again. */
  skipped: number;
  checked: number;
  added: number;
  boards: { url: number; page: number; probe: number };
  /** Of the boards from the site, careers pages read through their JobPosting data. */
  careersPages: number;
  /** Boards found that the name or the postings did not confirm: not kept. */
  unconfirmed: number;
  /** A board another company already has. */
  taken: number;
};

export type ImportOptions = {
  detect(c: DirectoryCompany): Promise<SiteBoard | null>;
  redetect?: boolean;
  /** Companies checked at once, each on its own site (4). */
  concurrency?: number;
  /** Check at most this many companies (for a trial run). */
  limit?: number;
  dryRun?: boolean;
  log?: (line: string) => void;
};

const keyOf = (ats: string, slug: string) => `${ats}:${slug.toLowerCase()}`;

export async function importDirectory(
  db: Db | null,
  directory: DirectoryCompany[],
  opts: ImportOptions,
): Promise<ImportStats> {
  const stats: ImportStats = {
    inDirectory: directory.length,
    skipped: 0,
    checked: 0,
    added: 0,
    boards: { url: 0, page: 0, probe: 0 },
    careersPages: 0,
    unconfirmed: 0,
    taken: 0,
  };
  const log = opts.log ?? (() => {});

  // One row per name; the directory has a few names twice.
  const byName = new Map<string, DirectoryCompany>();
  for (const c of directory) {
    const n = normalizeCompanyName(c.name);
    if (n && !byName.has(n)) byName.set(n, c);
  }

  type Known = {
    id: string;
    atsType: string | null;
    discoveredVia: string;
    website: string | null;
    careersUrl: string | null;
  };
  const known = new Map<string, Known>();
  const boardsTaken = new Set<string>();
  if (db) {
    const names = [...byName.keys()];
    for (let i = 0; i < names.length; i += 500) {
      const rows = await db
        .select({
          id: schema.companies.id,
          normalizedName: schema.companies.normalizedName,
          atsType: schema.companies.atsType,
          discoveredVia: schema.companies.discoveredVia,
          website: schema.companies.website,
          careersUrl: schema.companies.careersUrl,
        })
        .from(schema.companies)
        .where(inArray(schema.companies.normalizedName, names.slice(i, i + 500)));
      for (const r of rows) known.set(r.normalizedName, r);
    }
    const boards = await db
      .select({ ats: schema.companies.atsType, slug: schema.companies.atsSlug })
      .from(schema.companies)
      .where(isNotNull(schema.companies.atsType));
    for (const b of boards) if (b.ats && b.slug) boardsTaken.add(keyOf(b.ats, b.slug));
  }

  const todo = [...byName].filter(([name]) => {
    const k = known.get(name);
    const skip = !!k && (!!k.atsType || (k.discoveredVia === "remoteintech" && !opts.redetect));
    if (skip) stats.skipped++;
    return !skip;
  });
  const queue = todo.slice(0, opts.limit ?? todo.length);

  async function handle(normalizedName: string, c: DirectoryCompany) {
    stats.checked++;
    let found: SiteBoard | null = null;
    try {
      found = await opts.detect(c);
    } catch (e) {
      log(`  ${c.name}: detection failed (${e instanceof Error ? e.message : String(e)})`);
    }
    if (found && !found.verified) {
      stats.unconfirmed++;
      log(`  ${c.name}: ${found.board.ats}/${found.board.slug} (${found.via}) not confirmed, not kept`);
      found = null;
    }
    if (found && boardsTaken.has(keyOf(found.board.ats, found.board.slug))) {
      stats.taken++;
      log(`  ${c.name}: ${found.board.ats}/${found.board.slug} already belongs to another company`);
      found = null;
    }
    if (found) {
      boardsTaken.add(keyOf(found.board.ats, found.board.slug));
      stats.boards[found.via]++;
      if (found.board.ats === "careers-jsonld") stats.careersPages++;
      log(`  ${c.name}: ${found.board.ats}/${found.board.slug} (${found.via})`);
    }
    if (!db || opts.dryRun) return;
    const board = found ? { atsType: found.board.ats, atsSlug: found.board.slug, atsVerified: true } : {};
    const existing = known.get(normalizedName);
    if (existing) {
      await db
        .update(schema.companies)
        .set({
          website: existing.website ?? c.website,
          careersUrl: existing.careersUrl ?? c.careersUrl,
          ...board,
        })
        .where(eq(schema.companies.id, existing.id));
    } else {
      const rows = await db
        .insert(schema.companies)
        .values({
          name: c.name,
          normalizedName,
          website: c.website,
          careersUrl: c.careersUrl,
          discoveredVia: "remoteintech",
          ...board,
        })
        .onConflictDoNothing()
        .returning({ id: schema.companies.id });
      if (rows.length) stats.added++;
    }
  }

  let next = 0;
  const workers = Array.from({ length: Math.max(1, opts.concurrency ?? 4) }, async () => {
    while (next < queue.length) {
      const [name, c] = queue[next++];
      await handle(name, c);
    }
  });
  await Promise.all(workers);
  return stats;
}
