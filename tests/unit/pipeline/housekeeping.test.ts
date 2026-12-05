import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { databaseSize, formatStorage, housekeep, STORAGE_WARN_BYTES } from "@/lib/pipeline/housekeeping";
import type { Db } from "@/lib/profile/store";

const NOW = new Date("2026-12-05T00:30:00Z");
const OLD = new Date("2026-08-01T00:00:00Z"); // first seen 126 days before NOW
const RECENT = new Date("2026-11-20T00:00:00Z");
const CLOSED = new Date("2026-08-20T00:00:00Z");

let db: Db;
let userId: string;
let otherId: string;
const job: Record<string, string> = {};

type Spec = { firstSeenAt: Date; closedAt: Date | null };
const specs: Record<string, Spec> = {
  oldClosed: { firstSeenAt: OLD, closedAt: CLOSED },
  oldClosedDismissed: { firstSeenAt: OLD, closedAt: CLOSED },
  oldClosedSaved: { firstSeenAt: OLD, closedAt: CLOSED },
  oldClosedAppliedByOther: { firstSeenAt: OLD, closedAt: CLOSED },
  oldClosedTailored: { firstSeenAt: OLD, closedAt: CLOSED },
  oldOpenDismissed: { firstSeenAt: OLD, closedAt: null },
  oldClosesLater: { firstSeenAt: OLD, closedAt: new Date("2026-12-20T00:00:00Z") },
  recentClosed: { firstSeenAt: RECENT, closedAt: new Date("2026-11-25T00:00:00Z") },
};

beforeAll(async () => {
  const pg = drizzle(new PGlite(), { schema });
  await migrate(pg, { migrationsFolder: "./drizzle" });
  db = pg as unknown as Db;
  const [u, o] = await pg
    .insert(schema.users)
    .values([{ email: "nadia@example.com" }, { email: "tomas@example.com" }])
    .returning();
  userId = u.id;
  otherId = o.id;
  const [c] = await pg
    .insert(schema.companies)
    .values({ name: "Fernhill Software", normalizedName: "fernhill software", discoveredVia: "seed" })
    .returning();
  for (const [key, s] of Object.entries(specs)) {
    const [j] = await pg
      .insert(schema.jobs)
      .values({
        companyId: c.id,
        source: "greenhouse",
        tier: 1,
        sourceJobId: key,
        title: "Backend Engineer",
        normalizedTitle: "backend engineer",
        applyUrl: `https://example.com/${key}`,
        canonicalUrl: `https://example.com/${key}`,
        contentHash: key,
        firstSeenAt: s.firstSeenAt,
        closedAt: s.closedAt,
      })
      .returning();
    job[key] = j.id;
  }
  await pg.insert(schema.jobMatches).values([
    { userId, jobId: job.oldClosed, status: "new" },
    { userId, jobId: job.oldClosedDismissed, status: "dismissed" },
    { userId, jobId: job.oldClosedSaved, status: "saved" },
    { userId, jobId: job.oldClosedAppliedByOther, status: "seen" },
    { userId: otherId, jobId: job.oldClosedAppliedByOther, status: "applied" },
    { userId, jobId: job.oldOpenDismissed, status: "dismissed" },
  ]);
  await pg.insert(schema.tailorings).values({ userId, jobId: job.oldClosedTailored, jdRaw: "x", jdClean: "x" });
  await pg.insert(schema.llmCache).values([
    { key: "old", output: {}, createdAt: new Date("2026-09-01T00:00:00Z") },
    { key: "recent", output: {}, createdAt: new Date("2026-11-30T00:00:00Z") },
  ]);
}, 30_000);

describe("housekeeping (PGlite, real migrations)", () => {
  it("deletes closed jobs first seen over 90 days ago that nobody tracks or tailored, and old cache rows", async () => {
    const r = await housekeep(db, NOW);
    expect(r).toEqual({ jobsDeleted: 2, cacheRowsDeleted: 1 });

    const left = new Set((await db.select({ id: schema.jobs.id }).from(schema.jobs)).map((j) => j.id));
    const kept = Object.keys(specs).filter((k) => left.has(job[k]));
    expect(kept.sort()).toEqual(
      [
        "oldClosedSaved",
        "oldClosedAppliedByOther",
        "oldClosedTailored",
        // Open: deleting it would bring it back as new on the next run and lose the dismissal.
        "oldOpenDismissed",
        // A close date still to come (a job board's expiry) is open.
        "oldClosesLater",
        "recentClosed",
      ].sort(),
    );

    // The deleted jobs' matches go with them; the others stay.
    const matches = await db.select({ jobId: schema.jobMatches.jobId }).from(schema.jobMatches);
    expect(matches.some((m) => m.jobId === job.oldClosed || m.jobId === job.oldClosedDismissed)).toBe(false);
    expect(matches).toHaveLength(4);

    const cache = await db.select({ key: schema.llmCache.key }).from(schema.llmCache);
    expect(cache.map((c) => c.key)).toEqual(["recent"]);
  });

  it("does nothing on a second run", async () => {
    expect(await housekeep(db, NOW)).toEqual({ jobsDeleted: 0, cacheRowsDeleted: 0 });
  });

  it("reads the database size in bytes", async () => {
    const bytes = await databaseSize(db);
    expect(bytes).toBeGreaterThan(0);
    expect(STORAGE_WARN_BYTES).toBe(800 * 1024 * 1024);
  });

  it("formats sizes for Settings", () => {
    const MB = 1024 * 1024;
    expect(formatStorage(42.4 * MB)).toBe("42 MB");
    expect(formatStorage(0.2 * MB)).toBe("1 MB");
    expect(formatStorage(812 * MB)).toBe("812 MB");
    expect(formatStorage(1024 * MB)).toBe("1 GB");
    expect(formatStorage(1.24 * 1024 * MB)).toBe("1.2 GB");
  });
});
