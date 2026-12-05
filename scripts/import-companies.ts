/**
 * Imports remote-friendly companies from the remoteintech/remote-jobs directory and finds
 * each one's job board (docs/JOB_SOURCES.md sections 3 and 6).
 *
 *   pnpm companies:import                      new companies only: DATABASE_URL from env or .env.local
 *   pnpm companies:import --redetect           also look again for companies imported without a board
 *   pnpm companies:import --dry-run --limit=20 detect and print, write nothing (no database needed)
 *
 * GitHub Actions runs it every week (.github/workflows/companies-weekly.yml).
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/lib/db/schema";
import { createPoliteClient } from "../src/lib/http/polite";
import { importDirectory } from "../src/lib/companies/import";
import { fetchDirectory, REMOTEINTECH_REPO } from "../src/lib/companies/remoteintech";
import { detectBoardForSite } from "../src/lib/companies/site-detect";
import { createSiteDeps } from "../src/lib/companies/site-fetch";
import type { Db } from "../src/lib/profile/store";

config({ path: [".env.local", ".env"], quiet: true });

const flag = (name: string) => process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const value = (name: string) => flag(name)?.split("=")[1];
const dryRun = !!flag("dry-run");
const redetect = !!flag("redetect");
const limit = Number(value("limit")) || undefined;
const verbose = !!flag("verbose") || dryRun;

const url = process.env.DATABASE_URL;
if (!url && !dryRun) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local, or run with --dry-run.");
  process.exit(1);
}
const sql = url && !dryRun ? postgres(url, { max: 3, prepare: false }) : null;
const db = sql ? (drizzle(sql, { schema }) as unknown as Db) : null;

async function main() {
  const started = Date.now();
  const http = createPoliteClient();
  const deps = createSiteDeps(http);
  try {
    const directory = await fetchDirectory(http);
    console.log(`${directory.length} companies in ${REMOTEINTECH_REPO}`);
    const stats = await importDirectory(db, directory, {
      detect: (c) => detectBoardForSite(c, deps),
      redetect,
      limit,
      dryRun,
      log: verbose ? (line) => console.log(line) : undefined,
    });
    const found = stats.boards.url + stats.boards.page + stats.boards.probe;
    console.log(
      `\n${stats.checked} checked, ${stats.skipped} already known, ${stats.added} added; ` +
        `${found} boards (${stats.boards.url} from the URL, ${stats.boards.page} from the site (${stats.careersPages} of them careers pages), ${stats.boards.probe} by probe), ` +
        `${stats.unconfirmed} not confirmed, ${stats.taken} already taken; ` +
        `${Math.round((Date.now() - started) / 1000)} s${dryRun ? " (dry run, nothing written)" : ""}`,
    );
  } finally {
    await sql?.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
