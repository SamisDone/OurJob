import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { SHELL_USERS, signInAs } from "./helpers";

/**
 * Companies on stored data: two fictional companies this suite adds and
 * removes. The add dialog is tested on the preview, whose detection is fake, so
 * no company website is fetched. SHOTS_DIR=<folder> also saves the screen.
 */
const url = process.env.DATABASE_URL ?? "postgres://ourjob:ourjob@localhost:5433/ourjob";
const KEEP = "00000000-0000-4000-8000-0000000000d1";
const DROP = "00000000-0000-4000-8000-0000000000d2";

const clean = async (sql: postgres.Sql) => {
  await sql`delete from companies where id in (${KEEP}, ${DROP})`;
  await sql`update search_preferences set data = jsonb_set(data, '{excludedCompanies}',
              coalesce((select jsonb_agg(c) from jsonb_array_elements(data->'excludedCompanies') c
                        where c <> to_jsonb('Quillstack E2E'::text)), '[]'::jsonb))
            where user_id = ${SHELL_USERS.companies.id} and data ? 'excludedCompanies'`;
};

const seed = async (sql: postgres.Sql) => {
  await clean(sql);
  await sql`insert into companies (id, name, normalized_name, website, ats_type, ats_slug, ats_verified, discovered_via, open_roles_count, last_crawled_at)
            values (${KEEP}, 'Quillstack E2E', 'e2e quillstack', 'https://quillstack.example', 'ashby', 'e2e-quillstack', false, 'remoteintech', 9, now()),
                   (${DROP}, 'Fernway E2E', 'e2e fernway', 'https://fernway.example', null, null, false, 'aggregator', null, null)`;
};

test("an owner stops and starts checking a company, confirms its board, hides it and removes another", async ({
  page,
  context,
  baseURL,
}, info) => {
  test.skip(info.project.name === "phone", "Changes shared rows: one project is enough.");
  // A separate person: hiding saves search preferences, which would change the confirmed person's onboarding.
  const user = SHELL_USERS.companies;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await seed(sql);
  try {
    await ownerFlow(page);
  } finally {
    await clean(sql);
    await sql.end();
  }
});

async function ownerFlow(page: Page) {
  await page.goto("/companies");
  await expect(page.getByRole("heading", { level: 1, name: "Companies" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Companies" }).first()).toHaveAttribute("aria-current", "page");

  const find = page.getByRole("textbox", { name: "Find a company" });
  await find.fill("Quillstack E2E");
  const row = page.getByRole("row", { name: /Quillstack E2E/ });
  await expect(row).toBeVisible();
  await expect(row.getByText("Board not confirmed")).toBeVisible();
  await expect(row.getByRole("link", { name: "Ashby" })).toHaveAttribute(
    "href",
    "https://jobs.ashbyhq.com/e2e-quillstack",
  );

  const actions = row.getByRole("button", { name: "Actions for Quillstack E2E" });
  await actions.click();
  await page.getByRole("menuitem", { name: "Confirm job board" }).click();
  await expect(row.getByText("Board not confirmed")).toHaveCount(0);

  await actions.click();
  await page.getByRole("menuitem", { name: "Stop checking" }).click();
  await expect(row.getByText("Not checked")).toBeVisible();
  // The row changes before the save; reload only once it is saved.
  await expect(page.getByText("Checking stopped.")).toBeVisible();
  await page.reload();
  await find.fill("Quillstack E2E");
  await expect(row.getByText("Not checked")).toBeVisible();
  await actions.click();
  await page.getByRole("menuitem", { name: "Start checking" }).click();
  await expect(row.getByText("Not checked")).toHaveCount(0);

  await actions.click();
  await page.getByRole("menuitem", { name: "Hide from my feed" }).click();
  await expect(row.getByText("Hidden for you")).toBeVisible();
  await expect(page.getByText("Hidden from your feed.")).toBeVisible();
  await page.reload();
  await find.fill("Quillstack E2E");
  await expect(row.getByText("Hidden for you")).toBeVisible();
  await actions.click();
  await page.getByRole("menuitem", { name: "Show in my feed" }).click();
  await expect(row.getByText("Hidden for you")).toHaveCount(0);

  // A company without a board shows under All only.
  await find.fill("Fernway E2E");
  await expect(page.getByText("No company matches “Fernway E2E”.")).toBeVisible();
  await page.getByRole("radio", { name: /^All/ }).click();
  const fernway = page.getByRole("row", { name: /Fernway E2E/ });
  await expect(fernway.getByText("None found")).toBeVisible();
  await fernway.getByRole("button", { name: "Actions for Fernway E2E" }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  const removed = page.waitForResponse(
    (r) => r.request().method() === "DELETE" && r.url().includes(`/api/companies/${DROP}`),
  );
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  expect((await removed).status()).toBe(200);
  await expect(fernway).toHaveCount(0);
  await page.reload();
  await page.getByRole("radio", { name: /^All/ }).click();
  await find.fill("Fernway E2E");
  await expect(page.getByRole("row", { name: /Fernway E2E/ })).toHaveCount(0);

  // The command palette finds a company and opens it on the Companies screen.
  await page.goto("/settings");
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog");
  await palette.getByRole("combobox").fill("quillstack e2e");
  await palette.getByRole("option", { name: /Quillstack E2E/ }).click();
  await expect(page).toHaveURL(/\/companies\?q=Quillstack/);
  await expect(find).toHaveValue("Quillstack E2E");
  await expect(row).toBeVisible();
}

test("the add dialog finds a board and tracks the company (preview)", async ({ page, context, baseURL }) => {
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  await page.goto("/preview/companies");
  await page.getByRole("button", { name: "Add a company" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a company" });
  await dialog.getByRole("button", { name: "Find job board" }).click();
  await expect(dialog.getByText("Paste the company's careers page or website.")).toBeVisible();
  await dialog.getByLabel("Careers page or website").fill("https://www.brightloom.example/careers");
  await dialog.getByRole("button", { name: "Find job board" }).click();
  await expect(dialog.getByText("Found a Greenhouse board with 23 open roles.")).toBeVisible();
  await expect(dialog.getByLabel("Company name")).toHaveValue("Brightloom");
  await dialog.getByRole("button", { name: "Track this company" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("row", { name: /Brightloom/ })).toBeVisible();

  await page.getByRole("button", { name: "Add a company" }).click();
  await dialog.getByLabel("Careers page or website").fill("none.example");
  await dialog.getByRole("button", { name: "Find job board" }).click();
  await expect(dialog.getByText("No job board we can read was found there.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Track this company" })).toHaveCount(0);
});

test("someone who is not an owner can only hide companies (preview)", async ({ page, context, baseURL }) => {
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  await page.goto("/preview/companies?state=member");
  await expect(page.getByRole("button", { name: "Add a company" })).toHaveCount(0);
  await page.getByRole("button", { name: "Actions for Ledgerly" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Hide from my feed"]);
});

const dir = process.env.SHOTS_DIR;
for (const theme of ["light", "dark"] as const) {
  test(`Companies screenshot in ${theme}`, async ({ browser, baseURL }, info) => {
    test.skip(!dir, "Set SHOTS_DIR to take screenshots.");
    const w = info.project.name === "phone" ? 390 : 1440;
    const context = await browser.newContext({ ...info.project.use, colorScheme: theme });
    const user = SHELL_USERS.confirmed;
    await signInAs(context, baseURL!, user.email, user.name, user.id);
    const page = await context.newPage();
    await page.goto("/preview/companies");
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `${dir}/companies-${w}-${theme}.png`, fullPage: true });
    await page.getByRole("button", { name: "Actions for Tidewater Health" }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/companies-menu-${w}-${theme}.png` });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Add a company" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a company" });
    await dialog.getByLabel("Careers page or website").fill("brightloom.example/probe");
    await dialog.getByRole("button", { name: "Find job board" }).click();
    await dialog.getByText(/Found a Greenhouse board/).waitFor();
    await page.screenshot({ path: `${dir}/companies-add-${w}-${theme}.png` });
    for (const state of ["empty", "error", "loading"]) {
      await page.goto(`/preview/companies?state=${state}`);
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${dir}/companies-${state}-${w}-${theme}.png` });
    }
    await context.close();
  });
}
