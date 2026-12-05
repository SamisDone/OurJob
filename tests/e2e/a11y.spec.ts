import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { SHELL_USERS, signInAs } from "./helpers";

/**
 * Every page and the main overlays, scanned with axe for WCAG 2.2 A and AA,
 * on desktop and phone, in light and dark. Any WCAG violation fails; axe's
 * best-practice findings are attached to the report. A11Y_LOG=1 prints them.
 */
const url = process.env.DATABASE_URL ?? "postgres://ourjob:ourjob@localhost:5433/ourjob";
const JD = readFileSync("tests/fixtures/jds/01-lumen-backend.txt", "utf8");
const COMPANY = "00000000-0000-4000-8000-0000000000e1";
const JOB = "00000000-0000-4000-8000-0000000000e2";
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// Left in place after the run: the desktop and phone projects run in separate
// workers, and one worker's cleanup deleted the rows while the other still used them.
test.beforeAll(async () => {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`insert into companies (id, name, normalized_name, website, ats_type, ats_slug, ats_verified, discovered_via)
              values (${COMPANY}, 'Orbitly', 'e2e orbitly', 'https://orbitly.example', 'ashby', 'e2e-orbitly', true, 'seed')
              on conflict do nothing`;
    await sql`insert into jobs (id, company_id, source, tier, source_job_id, title, normalized_title, description_text,
                apply_url, canonical_url, location_raw, workplace, remote_scope, posted_at, posted_at_source, content_hash)
              values (${JOB}, ${COMPANY}, 'ashby', 1, 'e2e-a11y', 'Backend Engineer', 'backend engineer',
                'Orbitly builds billing software in Go on PostgreSQL. Work from anywhere.',
                'https://jobs.ashbyhq.com/e2e-orbitly/1', 'https://jobs.ashbyhq.com/e2e-orbitly/1', 'Remote', 'remote',
                ${sql.json({ kind: "worldwide", confidence: "structured" })}, now() - interval '1 day', 'source_field', 'e2e-a11y')
              on conflict do nothing`;
    await sql`insert into job_matches (user_id, job_id, prefilter_score, fit_score, fit_reasons, gaps, eligibility, scored_at)
              values (${SHELL_USERS.editor.id}, ${JOB}, 0.9, 80, ${sql.json(["Go matches."])}, ${sql.json(["Terraform"])}, 'eligible', now())
              on conflict do nothing`;
  } finally {
    await sql.end();
  }
});

type Found = { where: string; id: string; impact: string | null | undefined; help: string; targets: string[] };

for (const theme of ["light", "dark"] as const) {
  test(`no WCAG violations on any page or overlay (${theme})`, async ({ browser, baseURL }, info) => {
    test.setTimeout(240_000);
    const phone = info.project.name === "phone";
    const options = {
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      colorScheme: theme,
      isMobile: phone,
      hasTouch: phone,
    };
    const wcag: Found[] = [];
    const other: Found[] = [];
    const scan = async (page: Page, where: string, { menuOpen = false } = {}) => {
      await page.waitForLoadState("networkidle");
      // Past entry animations, so colors are final.
      await page.waitForTimeout(300);
      // Reflow (WCAG 1.4.10): nothing may widen the page past the window. Radix's scroll
      // lock reads the extra width as a scrollbar and pads the body by it, which once
      // pushed an open menu off the screen on phones.
      const width = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth,
        window: document.documentElement.clientWidth,
      }));
      if (width.page > width.window)
        wcag.push({
          where,
          id: "reflow",
          impact: "serious",
          help: `page is ${width.page} px wide in a ${width.window} px window`,
          targets: [],
        });
      const axe = new AxeBuilder({ page }).withTags([...WCAG, "best-practice"]);
      // An open Radix menu is modal: it marks the rest of the page aria-hidden and traps
      // focus inside the menu, so nothing hidden can be reached. axe accepts that for
      // aria-modal dialogs but cannot tell for menus, so this one rule is off while a
      // menu is open (DECISIONS.md, "Accessibility pass").
      if (menuOpen) axe.disableRules(["aria-hidden-focus"]);
      const r = await axe.analyze();
      for (const v of r.violations) {
        const f = {
          where,
          id: v.id,
          impact: v.impact,
          help: v.help,
          targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
        };
        (v.tags.some((t) => WCAG.includes(t)) ? wcag : other).push(f);
      }
    };

    const anon = await browser.newContext(options);
    const a = await anon.newPage();
    for (const path of ["/", "/sign-in", "/privacy", "/demo"]) {
      await a.goto(path);
      await scan(a, path);
    }
    await anon.close();

    const fresh = await browser.newContext(options);
    await signInAs(fresh, baseURL!, SHELL_USERS.fresh.email, SHELL_USERS.fresh.name, SHELL_USERS.fresh.id);
    const f = await fresh.newPage();
    await f.goto("/onboarding");
    await scan(f, "/onboarding");
    await f.goto("/today");
    await scan(f, "/today without a profile");
    await fresh.close();

    const ctx = await browser.newContext(options);
    const u = SHELL_USERS.editor;
    await signInAs(ctx, baseURL!, u.email, u.name, u.id);
    const p = await ctx.newPage();
    for (const path of [
      "/today",
      "/tracker",
      "/companies",
      "/profile",
      "/settings",
      "/tailor",
      `/jobs/${JOB}`,
      "/no-such-page",
      "/preview/today",
      "/preview/tracker",
      "/preview/companies",
      "/preview/tailor",
    ]) {
      await p.goto(path);
      await scan(p, path);
    }

    await p.goto("/today");
    await p.locator("#main").getByText("Backend Engineer").first().click();
    await scan(p, "job sheet");
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Search", exact: true }).click();
    await p.getByRole("dialog").getByRole("combobox").fill("backend");
    await expect(p.getByRole("option", { name: /Backend Engineer at Orbitly/ })).toBeVisible();
    await scan(p, "command palette with results");
    await p.keyboard.press("Escape");
    if (phone) {
      await p.getByRole("button", { name: /^More/ }).click();
      await scan(p, "phone menu");
      await p.keyboard.press("Escape");
    } else {
      await p.getByRole("button", { name: /^Account: / }).click();
      await scan(p, "account menu", { menuOpen: true });
      await p.keyboard.press("Escape");
    }

    const res = await ctx.request.post("/api/tailor", { data: { jd: JD } });
    const id = JSON.parse((await res.text()).trim().split("\n").at(-1)!).id as string;
    await p.goto(`/tailor/${id}`);
    await scan(p, "tailored CV");
    for (const tab of ["LaTeX", "Changes", "Edit"]) {
      await p.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
      await scan(p, `tailored CV, ${tab} tab`);
    }
    await p.getByRole("button", { name: "Tailor again" }).click();
    await scan(p, "Tailor again dialog");
    await p.keyboard.press("Escape");
    await p
      .getByRole("button", { name: /: missing\. Options$/ })
      .first()
      .click();
    await scan(p, "missing keyword menu", { menuOpen: true });
    await p.getByRole("menuitem", { name: "I have this" }).click();
    await scan(p, "I have this sheet");
    await ctx.close();

    await info.attach("best-practice", { body: JSON.stringify(other, null, 2), contentType: "application/json" });
    if (process.env.A11Y_LOG) console.log(JSON.stringify({ wcag, other }, null, 1));
    expect(wcag, wcag.map((x) => `${x.where}: ${x.id} (${x.help}) ${x.targets.join(" | ")}`).join("\n")).toEqual([]);
  });
}
