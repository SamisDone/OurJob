import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { SHELL_USERS, signInAs } from "./helpers";

/** The pages anyone can open: the landing page, the demo and privacy. */

test("signed-out visitors get the landing page, which leads to the demo", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Tailored CVs and fresh remote jobs/);
  await expect(page.getByText("Estimated ATS match")).toBeVisible();
  await page.getByRole("link", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByRole("heading", { name: "Demo", level: 1 })).toBeVisible();
});

test("signed-in people go straight to Today from the landing page", async ({ page, context, baseURL }) => {
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  await page.goto("/");
  await expect(page).toHaveURL(/\/today$/);
});

test("a saved example opens without a live run", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: /Senior Backend Engineer at Lumen Labs/ }).click();
  await expect(page.getByText("Nadia Chowdhury is not a real person")).toBeVisible();
  await expect(page.getByText("Estimated ATS match")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open in Overleaf" }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("the demo tailors a pasted post live, and EEA visitors get the examples only", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "desktop", "One live run is enough.");
  test.setTimeout(60_000);
  await page.goto("/demo");
  await page.getByLabel("Job post").fill(readFileSync("tests/fixtures/jds/01-lumen-backend.txt", "utf8"));
  await page.getByRole("button", { name: "Tailor Nadia's CV" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Reading the job" })).toBeVisible();
  await expect(page.getByText("Nadia Chowdhury is not a real person")).toBeVisible({ timeout: 30_000 });

  const eu = await browser.newContext({ extraHTTPHeaders: { "x-vercel-ip-country": "DE" } });
  const euPage = await eu.newPage();
  await euPage.goto(`${info.project.use.baseURL ?? ""}/demo`);
  await expect(euPage.getByText("Examples only in your region")).toBeVisible();
  await expect(euPage.getByRole("button", { name: "Tailor Nadia's CV" })).toBeDisabled();
  await eu.close();
});

test("privacy is public and says what goes to Google", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: "What goes to Google" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Google's Gemini API terms" })).toHaveAttribute(
    "href",
    "https://ai.google.dev/gemini-api/terms",
  );
});
