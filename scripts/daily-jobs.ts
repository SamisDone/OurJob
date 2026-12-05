/**
 * The daily job pipeline (docs/ARCHITECTURE.md section 8).
 *
 *   pnpm jobs:daily                                  full run: DATABASE_URL and KEYS_SECRET from env or .env.local
 *   pnpm jobs:daily --dry-run --limit-companies=5    fetch and filter, print the best matches, write nothing
 *   pnpm jobs:daily --source=greenhouse --no-llm     one ATS, no scoring
 *
 * GitHub Actions runs it every morning (.github/workflows/daily-jobs.yml).
 */
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/lib/db/schema";
import { createPoliteClient } from "../src/lib/http/polite";
import type { CacheStore } from "../src/lib/llm/cache";
import { getUserKey } from "../src/lib/keys/store";
import { createGeminiProvider } from "../src/lib/llm/gemini";
import type { LLMProvider } from "../src/lib/llm/types";
import { runDailyPipeline, type Company } from "../src/lib/pipeline/run";
import { loadSeed, loadWellKnown, markWellKnown, upsertSeed } from "../src/lib/pipeline/seed";
import type { Db } from "../src/lib/profile/store";
import { FEEDS, type FeedId } from "../src/lib/sources/feeds";
import { ADAPTERS } from "../src/lib/sources/boards";
import type { AtsType } from "../src/lib/sources/types";

config({ path: [".env.local", ".env"], quiet: true });

const flag = (name: string) => process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const value = (name: string) => flag(name)?.split("=")[1];
const dryRun = !!flag("dry-run");
const noLlm = !!flag("no-llm") || dryRun;
const limitCompanies = Number(value("limit-companies")) || undefined;
const source = value("source") as AtsType | FeedId | undefined;
const SOURCES = [...Object.keys(ADAPTERS), ...Object.keys(FEEDS)];
if (source && !SOURCES.includes(source)) {
  console.error(`Unknown --source=${source}. Use ${SOURCES.join(", ")}.`);
  process.exit(1);
}

// Set by the app's "Run search now" button through the workflow input run_id: the log row it made.
const runIdInput = process.env.PIPELINE_RUN_ID?.trim();
const runId =
  runIdInput && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(runIdInput)
    ? runIdInput
    : undefined;
if (runIdInput && !runId) console.warn("PIPELINE_RUN_ID is not a run id; this run logs a row of its own.");

const url = process.env.DATABASE_URL;
if (!url && !dryRun) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local, or run with --dry-run.");
  process.exit(1);
}
const sql = url ? postgres(url, { max: 3, prepare: false }) : null;
const db = sql ? (drizzle(sql, { schema }) as unknown as Db) : null;

// Each person's matches are scored on their own Gemini key (saved encrypted in Settings), never the
// deployment's: the free tier must not receive personal data, and a profile is personal data.
// Lite only, one request per batch: no Flash fallback (its 20 free requests a day are the tailoring
// backup) and no second request when an answer is slow. A batch that fails waits for the next run.
const keysSecret = process.env.KEYS_SECRET;
const llmOff = noLlm || (process.env.LLM_PROVIDER || "gemini") !== "gemini";
if (!llmOff && !keysSecret) console.warn("KEYS_SECRET is not set: jobs are stored with prefilter scores only.");
const providerFor = async (userId: string): Promise<LLMProvider | null> => {
  if (llmOff || !keysSecret || !db) return null;
  const apiKey = await getUserKey(db, userId, keysSecret);
  if (!apiKey) return null;
  return createGeminiProvider({
    apiKey,
    model: process.env.LLM_MODEL || "gemini-3.5-flash-lite",
    fallbackModel: undefined,
    slowMs: 10 * 60_000,
    rpm: Number(process.env.LLM_RPM) || undefined,
    log: () => {},
  });
};

const cache: CacheStore = db
  ? {
      async get(key) {
        const [row] = await db
          .select({ output: schema.llmCache.output })
          .from(schema.llmCache)
          .where(eq(schema.llmCache.key, key));
        return row?.output;
      },
      async set(key, output) {
        await db
          .insert(schema.llmCache)
          .values({ key, output })
          .onConflictDoUpdate({ target: schema.llmCache.key, set: { output } });
      },
    }
  : { get: async () => undefined, set: async () => {} };

async function main() {
  const seed = loadSeed();
  const started = Date.now();
  try {
    if (db && !dryRun) {
      const wellKnown = loadWellKnown();
      const added = await upsertSeed(db, seed, wellKnown);
      if (added) console.log(`Added ${added} companies from data/companies.seed.json`);
      const flagged = await markWellKnown(db, wellKnown);
      if (flagged) console.log(`Updated the well-known flag on ${flagged} companies`);
    }
    // A dry run reads the seed file, so it works without a database.
    const seedCompanies: Company[] | undefined = dryRun
      ? seed.map((c, i) => ({ id: `seed-${i}`, name: c.name, ats: c.ats, slug: c.slug, crawlCount: 0 }))
      : undefined;
    const summary = await runDailyPipeline(
      {
        db,
        // Remotive blocks more than 2 requests a minute (the run makes one); Workable asks for one every 3 s.
        http: createPoliteClient({ hostIntervalMs: { "remotive.com": 30_000, "apply.workable.com": 3_000 } }),
        provider: null,
        providerFor,
        cache,
        cacheFor: (userId) => ({
          get: cache.get,
          async set(key, output) {
            if (!db) return;
            await db
              .insert(schema.llmCache)
              .values({ key, output, userId })
              .onConflictDoUpdate({ target: schema.llmCache.key, set: { output, userId } });
          },
        }),
        log: (l) => console.log(l),
      },
      {
        trigger: process.env.GITHUB_EVENT_NAME === "workflow_dispatch" ? "manual" : "schedule",
        dryRun,
        limitCompanies,
        source,
        llmBudget: Number(process.env.LLM_DAILY_CALL_BUDGET) || 40,
        maxCompanies: Number(process.env.PIPELINE_MAX_COMPANIES) || 400,
        newCompaniesPerRun: Number(process.env.PIPELINE_NEW_COMPANIES_PER_RUN) || 50,
        runId,
        // Remotive's terms forbid using its jobs to attract signups (docs/JOB_SOURCES.md section 4).
        skipFeeds: /^(1|true|yes|on)$/i.test(process.env.OPEN_SIGN_IN?.trim() ?? "") ? ["remotive"] : undefined,
        feedKeys:
          process.env.JSEARCH_API_KEY && process.env.JSEARCH_HOST
            ? { jsearch: { apiKey: process.env.JSEARCH_API_KEY.trim(), host: process.env.JSEARCH_HOST.trim() } }
            : undefined,
        // The workflow stops at 30 minutes; fetching takes 2 to 3.
        scoreUntilMs: 20 * 60_000,
      },
      seedCompanies,
    );
    console.log(
      `\n${summary.status}: ${summary.companiesCrawled} companies checked, ${summary.jobsStored} jobs kept, ` +
        `${summary.jobsClosed} closed, ${summary.jobsScored} scored in ${summary.llmCalls} model calls, ` +
        `${Math.round((Date.now() - started) / 1000)} s`,
    );
    if (summary.companiesDiscovered)
      console.log(`  ${summary.companiesDiscovered} company boards found in apply links, checked from the next run`);
    for (const [s, n] of Object.entries(summary.sources))
      console.log(`  ${s}: ${n.fetched} fetched, ${n.new} new, ${n.errors} errors`);
    for (const e of summary.errors) console.log(`  error${e.company ? ` (${e.company})` : ""}: ${e.message}`);
    if (summary.preview.length) {
      console.log("\nBest matches by prefilter:");
      for (const p of summary.preview)
        console.log(
          `  ${p.prefilter.toFixed(2)}  ${p.eligibility.padEnd(10)}  ${p.title} at ${p.company} (${p.location})`,
        );
    }
    process.exitCode = summary.status === "failed" ? 1 : 0;
  } finally {
    await sql?.end();
  }
}

void main();
