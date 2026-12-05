import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { SHELL_USERS, signInAs } from "./helpers";

/**
 * Settings, Daily search (owners only): one fictional run this test adds and
 * removes. Its start is 3 hours ago, older than the run today.spec.ts seeds,
 * so Today never reads it as the latest. SHOTS_DIR=<folder> also saves it.
 */
const url = process.env.DATABASE_URL ?? "postgres://ourjob:ourjob@localhost:5433/ourjob";
const RUN = "00000000-0000-4000-8000-0000000000c1";

test("an owner sees the last runs and how each source did", async ({ page, context, baseURL }, info) => {
  test.skip(info.project.name === "phone" && !process.env.SHOTS_DIR, "Adds a shared row: one project is enough.");
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql`insert into pipeline_runs (id, started_at, finished_at, trigger, status, stats, errors)
            values (${RUN}, now() - interval '3 hours', now() - interval '3 hours' + interval '166 seconds', 'schedule', 'partial',
              ${sql.json({
                sources: {
                  greenhouse: { fetched: 912, new: 14, errors: 1 },
                  himalayas: { fetched: 80, new: 3, errors: 0 },
                },
                companiesCrawled: 310,
                jobsFetched: 992,
                jobsStored: 41,
                jobsScored: 12,
                llmCalls: 12,
                durationMs: 166_000,
                e2e: true,
              })},
              ${sql.json([{ source: "greenhouse", company: "Quillstack E2E", message: "That board was not found." }])})
            on conflict (id) do update set started_at = excluded.started_at, finished_at = excluded.finished_at`;
  try {
    await page.goto("/settings#daily-search");
    const section = page.getByRole("region", { name: "Daily search" });
    await expect(section.getByRole("heading", { name: "Daily search" })).toBeVisible();
    const row = section.getByRole("row", { name: /Some sources failed/ });
    await expect(row).toBeVisible();
    await expect(row.getByRole("cell", { name: "17", exact: true })).toBeVisible();
    const greenhouse = section.getByRole("row", { name: /Greenhouse/ });
    await expect(greenhouse).toContainText("at Quillstack E2E: That board was not found.");
    const dir = process.env.SHOTS_DIR;
    if (dir) {
      const w = info.project.name === "phone" ? 390 : 1440;
      for (const theme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await section.screenshot({ path: `${dir}/settings-runs-${w}-${theme}.png` });
      }
    }
  } finally {
    await sql`delete from pipeline_runs where id = ${RUN}`;
    await sql.end();
  }
});
