import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { dismissJob, restoreJob } from "@/lib/jobs/dismiss";
import type { Db } from "@/lib/profile/store";

const NOW = new Date("2026-12-05T06:00:00Z");
const SAVED_AT = new Date("2026-12-01T10:00:00Z");
let db: Db;
let userId: string;
let otherId: string;
const job: Record<string, string> = {};

const statusOf = async (jobId: string, user = userId) =>
  (
    await db
      .select({ status: schema.jobMatches.status, at: schema.jobMatches.statusChangedAt })
      .from(schema.jobMatches)
      .where(and(eq(schema.jobMatches.userId, user), eq(schema.jobMatches.jobId, jobId)))
  )[0];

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
  for (const key of ["fresh", "saved", "applied", "shared"]) {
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
      })
      .returning();
    job[key] = j.id;
  }
  await pg.insert(schema.jobMatches).values([
    { userId, jobId: job.fresh, status: "new" },
    { userId, jobId: job.saved, status: "saved", statusChangedAt: SAVED_AT },
    { userId, jobId: job.applied, status: "applied" },
    { userId, jobId: job.shared, status: "new" },
    { userId: otherId, jobId: job.shared, status: "saved" },
  ]);
}, 30_000);

describe("dismissing a job from Today (PGlite, real migrations)", () => {
  it("dismisses a new job and says what it was, so Undo can put it back", async () => {
    expect(await dismissJob(db, userId, job.fresh, NOW)).toEqual({ ok: true, previous: { status: "new", at: null } });
    expect((await statusOf(job.fresh)).status).toBe("dismissed");
    expect(await restoreJob(db, userId, job.fresh, { status: "new", at: null })).toBe(true);
    expect((await statusOf(job.fresh)).status).toBe("new");
  });

  it("puts a saved job back as saved, with its old date", async () => {
    const r = await dismissJob(db, userId, job.saved, NOW);
    expect(r).toEqual({ ok: true, previous: { status: "saved", at: SAVED_AT.toISOString() } });
    expect(await restoreJob(db, userId, job.saved, r.ok ? r.previous : { status: "new", at: null })).toBe(true);
    expect(await statusOf(job.saved)).toEqual({ status: "saved", at: SAVED_AT });
  });

  it("leaves a job further along the tracker alone", async () => {
    expect(await dismissJob(db, userId, job.applied, NOW)).toEqual({ ok: false, stage: "applied" });
    expect((await statusOf(job.applied)).status).toBe("applied");
  });

  it("changes only his match, and refuses jobs that are not his", async () => {
    await dismissJob(db, userId, job.shared, NOW);
    expect((await statusOf(job.shared, otherId)).status).toBe("saved");
    expect(await dismissJob(db, userId, "00000000-0000-0000-0000-000000000000", NOW)).toEqual({
      ok: false,
      stage: null,
    });
    expect(await dismissJob(db, userId, "not-an-id", NOW)).toEqual({ ok: false, stage: null });
  });

  it("restores only a dismissed job", async () => {
    // Undo after he moved it on elsewhere must not move it back.
    expect(await restoreJob(db, userId, job.applied, { status: "new", at: null })).toBe(false);
    expect((await statusOf(job.applied)).status).toBe("applied");
  });
});
