import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { setSaved } from "@/lib/jobs/feed";
import { formatMoved, getBoard, isTrackerStatus, moveJob, setNotes } from "@/lib/jobs/tracker";
import type { Db } from "@/lib/profile/store";

const NOW = new Date("2026-11-20T06:00:00Z");
let db: Db;
let userId: string;
let otherId: string;
const job: Record<string, string> = {};

const matchOf = async (jobId: string, user = userId) =>
  (
    await db
      .select()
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
  for (const [key, title, closedAt] of [
    ["api", "Backend Engineer, Public API", null],
    ["go", "Go Engineer", new Date("2026-11-10T00:00:00Z")],
    ["fresh", "Platform Engineer", null],
  ] as const) {
    const [j] = await pg
      .insert(schema.jobs)
      .values({
        companyId: c.id,
        source: "greenhouse",
        tier: 1,
        sourceJobId: key,
        title,
        normalizedTitle: title.toLowerCase(),
        applyUrl: `https://example.com/${key}`,
        canonicalUrl: `https://example.com/${key}`,
        contentHash: key,
        closedAt,
      })
      .returning();
    job[key] = j.id;
  }
  await pg.insert(schema.jobMatches).values([
    { userId, jobId: job.api, status: "saved", statusChangedAt: new Date("2026-11-18T10:00:00Z") },
    { userId, jobId: job.go, status: "applied", statusChangedAt: new Date("2026-11-19T10:00:00Z"), notes: "Sent" },
    { userId, jobId: job.fresh, status: "new" },
    { userId: otherId, jobId: job.fresh, status: "saved" },
  ]);
  // Two tailorings for one job: the board links the newer finished one.
  await pg.insert(schema.tailorings).values([
    { userId, jobId: job.go, jdRaw: "x", jdClean: "x", latex: "\\a", createdAt: new Date("2026-11-18T00:00:00Z") },
    { userId, jobId: job.go, jdRaw: "x", jdClean: "x", latex: "\\b", createdAt: new Date("2026-11-19T00:00:00Z") },
    { userId, jobId: job.go, jdRaw: "x", jdClean: "x", latex: null, createdAt: new Date("2026-11-19T12:00:00Z") },
  ]);
}, 30_000);

describe("tracker board (PGlite, real migrations)", () => {
  it("shows only his tracked jobs, newest move first, with the latest finished CV and a closed post", async () => {
    const board = await getBoard(db, userId, NOW);
    expect(board.map((c) => [c.title, c.status])).toEqual([
      ["Go Engineer", "applied"],
      ["Backend Engineer, Public API", "saved"],
    ]);
    const [go, api] = board;
    const [newest] = await db
      .select()
      .from(schema.tailorings)
      .where(eq(schema.tailorings.latex, "\\b"));
    expect(go).toMatchObject({ company: "Fernhill Software", notes: "Sent", tailoringId: newest.id, postClosed: true });
    expect(api).toMatchObject({ notes: "", tailoringId: null, postClosed: false, movedAt: "2026-11-18T10:00:00.000Z" });
  });

  it("moves a job and keeps the date Undo gives back", async () => {
    const at = new Date("2026-11-20T05:00:00Z");
    expect(await moveJob(db, userId, job.api, "interviewing", at)).toBe(true);
    expect(await matchOf(job.api)).toMatchObject({ status: "interviewing", statusChangedAt: at });
    const old = new Date("2026-11-18T10:00:00Z");
    expect(await moveJob(db, userId, job.api, "saved", old)).toBe(true);
    expect(await matchOf(job.api)).toMatchObject({ status: "saved", statusChangedAt: old });
  });

  it("removing a job takes it off the board but keeps the match", async () => {
    expect(await moveJob(db, userId, job.api, "new", NOW)).toBe(true);
    expect((await getBoard(db, userId, NOW)).map((c) => c.title)).toEqual(["Go Engineer"]);
    await moveJob(db, userId, job.api, "saved", NOW);
  });

  it("never touches another user's job or a bad id", async () => {
    expect(await moveJob(db, otherId, job.go, "offer", NOW)).toBe(false);
    expect(await moveJob(db, userId, "not-a-uuid", "offer", NOW)).toBe(false);
    expect(await setNotes(db, otherId, job.go, "hi")).toBe(false);
    expect((await matchOf(job.go)).status).toBe("applied");
    expect((await matchOf(job.fresh, otherId)).status).toBe("saved");
  });

  it("stores trimmed notes, and empty notes as none", async () => {
    expect(await setNotes(db, userId, job.go, "  Call on Friday \n")).toBe(true);
    expect((await matchOf(job.go)).notes).toBe("Call on Friday");
    await setNotes(db, userId, job.go, "   ");
    expect((await matchOf(job.go)).notes).toBeNull();
  });
});

describe("the Today star and the tracker", () => {
  it("saving and unsaving move only between new and saved", async () => {
    expect(await setSaved(db, userId, job.fresh, true)).toBe(true);
    expect((await matchOf(job.fresh)).status).toBe("saved");
    expect(await setSaved(db, userId, job.fresh, false)).toBe(true);
    expect((await matchOf(job.fresh)).status).toBe("new");
  });

  it("never moves an applied job back to new or saved", async () => {
    expect(await setSaved(db, userId, job.go, false)).toBe(true);
    expect(await setSaved(db, userId, job.go, true)).toBe(true);
    expect((await matchOf(job.go)).status).toBe("applied");
  });

  it("still says no for a job that is not his", async () => {
    expect(await setSaved(db, userId, "00000000-0000-4000-8000-000000000000", true)).toBe(false);
  });
});

describe("formatMoved", () => {
  const tz = "Asia/Dhaka";
  it("counts calendar days where he lives", () => {
    // 23:30 UTC on the 19th is already the 20th in Dhaka.
    expect(formatMoved("2026-11-19T23:30:00Z", NOW, tz)).toBe("Moved today");
    expect(formatMoved("2026-11-19T10:00:00Z", NOW, tz)).toBe("Moved yesterday");
    expect(formatMoved("2026-11-02T10:00:00Z", NOW, tz)).toBe("Moved 2 Nov");
    expect(formatMoved("2025-12-30T10:00:00Z", NOW, tz)).toBe("Moved 30 Dec 2025");
    expect(formatMoved(null, NOW, tz)).toBe("Date not kept");
  });

  it("knows the five columns and nothing else", () => {
    expect(["saved", "applied", "interviewing", "offer", "closed"].every(isTrackerStatus)).toBe(true);
    expect(["new", "dismissed", "seen", 3].some(isTrackerStatus)).toBe(false);
  });
});
