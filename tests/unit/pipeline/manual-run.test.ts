import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { getFeed } from "@/lib/jobs/feed";
import {
  dispatch,
  dispatchConfig,
  latestRun,
  RUN_COOLDOWN_MS,
  RUN_STALE_MS,
  RunStartError,
  startManualRun,
} from "@/lib/pipeline/manual-run";
import { searchPreferencesSchema } from "@/lib/profile/schema";
import type { Db } from "@/lib/profile/store";

// GitHub's real answers to one dispatch, and to an input the workflow does not declare.
const ok = readFileSync("tests/fixtures/actions/dispatch-200.json", "utf8");
const unexpected = readFileSync("tests/fixtures/actions/dispatch-422.json", "utf8");

const NOW = new Date("2026-12-05T10:00:00Z");
const cfg = { token: "test-token", repo: "owner/ourjob" };
const MIN = 60_000;

let db: Db;
let userId: string;
let sent: { url: string; init: RequestInit }[] = [];
const github =
  (status: number, body: string): typeof fetch =>
  async (url, init) => {
    sent.push({ url: String(url), init: init ?? {} });
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  };

beforeAll(async () => {
  const pg = drizzle(new PGlite(), { schema });
  await migrate(pg, { migrationsFolder: "./drizzle" });
  db = pg as unknown as Db;
  const [u] = await pg.insert(schema.users).values({ email: "nadia@example.com" }).returning();
  userId = u.id;
}, 30_000);

beforeEach(async () => {
  sent = [];
  await db.delete(schema.pipelineRuns);
});

const addRun = (values: Partial<typeof schema.pipelineRuns.$inferInsert>) =>
  db
    .insert(schema.pipelineRuns)
    .values({ trigger: "schedule", ...values })
    .returning()
    .then((r) => r[0]);

describe("dispatchConfig", () => {
  it("needs a token and an owner/name repo", () => {
    expect(dispatchConfig({})).toBeNull();
    expect(dispatchConfig({ GITHUB_DISPATCH_TOKEN: "t" })).toBeNull();
    expect(dispatchConfig({ GITHUB_DISPATCH_TOKEN: "t", GITHUB_REPO: "https://github.com/a/b" })).toBeNull();
    expect(dispatchConfig({ GITHUB_DISPATCH_TOKEN: " t ", GITHUB_REPO: "SamisDone/OurJob" })).toEqual({
      token: "t",
      repo: "SamisDone/OurJob",
    });
  });
});

describe("dispatch", () => {
  it("posts ref and run_id to the workflow and reads the run page from GitHub's answer", async () => {
    const r = await dispatch(cfg, "run-1", github(200, ok));
    expect(r).toEqual({ htmlUrl: JSON.parse(ok).html_url });
    expect(sent[0].url).toBe("https://api.github.com/repos/owner/ourjob/actions/workflows/daily-jobs.yml/dispatches");
    expect(sent[0].init.method).toBe("POST");
    expect(JSON.parse(String(sent[0].init.body))).toEqual({ ref: "main", inputs: { run_id: "run-1" } });
    const headers = sent[0].init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer test-token");
    expect(headers["user-agent"]).toMatch(/^OurJob\//);
  });

  it("says in plain words why GitHub refused", async () => {
    expect(await dispatch(cfg, "r", github(422, unexpected))).toEqual({
      error: expect.stringMatching(/older than this app/),
    });
    expect(await dispatch(cfg, "r", github(401, '{"message":"Bad credentials"}'))).toEqual({
      error: expect.stringMatching(/refused the token/),
    });
    expect(await dispatch(cfg, "r", github(404, '{"message":"Not Found"}'))).toEqual({
      error: expect.stringMatching(/GITHUB_REPO/),
    });
    const down: typeof fetch = async () => {
      throw new TypeError("fetch failed");
    };
    expect(await dispatch(cfg, "r", down)).toEqual({ error: expect.stringMatching(/did not answer/) });
  });
});

describe("startManualRun", () => {
  it("makes a queued manual run, dispatches it with its id and keeps the Actions page", async () => {
    const run = await startManualRun(db, userId, cfg, NOW, github(200, ok));
    expect(run).toMatchObject({ status: "running", stage: "queued", trigger: "manual", newMatches: null });
    expect(run.actionsUrl).toBe(JSON.parse(ok).html_url);
    expect(JSON.parse(String(sent[0].init.body)).inputs.run_id).toBe(run.id);
  });

  it("refuses while a run is going, without asking GitHub", async () => {
    await addRun({ startedAt: new Date(NOW.getTime() - 5 * MIN) });
    await expect(startManualRun(db, userId, cfg, NOW, github(200, ok))).rejects.toMatchObject({ status: 409 });
    expect(sent).toHaveLength(0);
  });

  it("waits 30 minutes after the last good run, and says when", async () => {
    const started = new Date(NOW.getTime() - 10 * MIN);
    await addRun({ startedAt: started, finishedAt: new Date(NOW.getTime() - 2 * MIN), status: "succeeded" });
    const e = await startManualRun(db, userId, cfg, NOW, github(200, ok)).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(RunStartError);
    expect(e).toMatchObject({ status: 429, retryAt: new Date(started.getTime() + RUN_COOLDOWN_MS) });
  });

  it("can try again at once after a failed run", async () => {
    await addRun({ startedAt: new Date(NOW.getTime() - MIN), finishedAt: NOW, status: "failed" });
    await expect(startManualRun(db, userId, cfg, NOW, github(200, ok))).resolves.toMatchObject({ stage: "queued" });
  });

  it("closes the row as failed when GitHub refuses, and the feed does not name it as the last search", async () => {
    await addRun({
      startedAt: new Date(NOW.getTime() - 120 * MIN),
      finishedAt: new Date(NOW.getTime() - 110 * MIN),
      status: "succeeded",
      stats: { sources: {}, companiesCrawled: 130, jobsScored: 4, llmCalls: 1 },
    });
    await expect(startManualRun(db, userId, cfg, NOW, github(422, unexpected))).rejects.toMatchObject({
      status: 502,
      message: expect.stringMatching(/older than this app/),
    });
    const run = await latestRun(db, userId, NOW);
    expect(run).toMatchObject({ status: "failed", trigger: "manual", error: expect.stringMatching(/older/) });
    const feed = await getFeed(db, userId, searchPreferencesSchema.parse({}), NOW);
    expect(feed.run?.companies).toBe(130);
  });
});

describe("latestRun", () => {
  it("closes a run that never finished as failed after the workflow's time limit", async () => {
    const row = await addRun({ startedAt: new Date(NOW.getTime() - RUN_STALE_MS - MIN) });
    const run = await latestRun(db, userId, NOW);
    expect(run).toMatchObject({ id: row.id, status: "failed", stage: "done", error: expect.stringMatching(/stopped/) });
  });

  it("reports progress from the stats and counts his new matches once they are written", async () => {
    const row = await addRun({
      startedAt: new Date(NOW.getTime() - 3 * MIN),
      stats: {
        sources: {},
        companiesCrawled: 0,
        companiesPlanned: 130,
        jobsFetched: 8153,
        jobsStored: 150,
        jobsScored: 0,
        llmCalls: 0,
        stage: "storing",
      },
    });
    expect(await latestRun(db, userId, NOW)).toMatchObject({
      status: "running",
      stage: "storing",
      companies: 130,
      jobsFetched: 8153,
      jobsKept: 150,
      newMatches: null,
    });

    await db
      .update(schema.pipelineRuns)
      .set({ stats: { ...row.stats!, stage: "scoring" } })
      .where(eq(schema.pipelineRuns.id, row.id));
    const [company] = await db.insert(schema.companies).values({ name: "Acme", normalizedName: "acme", discoveredVia: "seed" }).returning();
    const [job] = await db
      .insert(schema.jobs)
      .values({
        companyId: company.id,
        source: "greenhouse",
        sourceJobId: "1",
        tier: 1,
        title: "Backend Engineer",
        normalizedTitle: "backend engineer",
        applyUrl: "https://example.com/1",
        canonicalUrl: "https://example.com/1",
        contentHash: "h1",
      })
      .returning();
    await db.insert(schema.jobMatches).values({ userId, jobId: job.id, createdAt: NOW });
    expect(await latestRun(db, userId, NOW)).toMatchObject({ stage: "scoring", newMatches: 1 });
  });
});
