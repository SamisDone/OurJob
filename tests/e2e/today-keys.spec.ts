import { expect, test } from "@playwright/test";
import { SHELL_USERS, signInAs } from "./helpers";

/**
 * Today's keys (DESIGN.md 5.3) on the preview screen: fictional jobs, saves and
 * dismissals that are not stored. The dismiss API itself is covered in
 * tests/unit/jobs/dismiss.test.ts.
 */
test("j and k move, Enter opens, s saves, d and the sheet dismiss with Undo, / filters, t tailors", async ({
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name !== "desktop", "Keyboard shortcuts are for a physical keyboard.");
  const context = await browser.newContext();
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  const page = await context.newPage();
  await page.goto("/preview/today");
  const focused = page.locator(":focus");
  const sheet = page.getByRole("dialog");

  // Sorted by match: Senior Backend Engineer (88), then Backend Developer (84).
  // The keys listen once React has hydrated, so retry the first one. With
  // nothing focused, k focuses the first row, and again stays there.
  await expect(async () => {
    await page.keyboard.press("k");
    await expect(focused).toHaveText("Senior Backend Engineer", { timeout: 250 });
  }).toPass();
  await page.keyboard.press("j");
  await expect(focused).toHaveText("Backend Developer (Go, Python)");
  await page.keyboard.press("k");
  await expect(focused).toHaveText("Senior Backend Engineer");

  await page.keyboard.press("Enter");
  await expect(sheet.getByRole("heading", { name: "Senior Backend Engineer" })).toBeVisible();
  await page.keyboard.press("j");
  await expect(sheet.getByRole("heading", { name: "Backend Developer (Go, Python)" })).toBeVisible();

  await page.keyboard.press("s");
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();

  await page.keyboard.press("d");
  await expect(sheet).toBeHidden();
  const row = page.getByRole("button", { name: "Backend Developer (Go, Python)" });
  await expect(row).toHaveCount(0);
  await page
    .locator("[data-sonner-toast]", { hasText: "Dismissed." })
    .getByRole("button", { name: "Undo" })
    .click();
  await expect(row).toHaveCount(1);

  // The sheet's button does what d does.
  await row.click();
  await sheet.getByRole("button", { name: "Dismiss job" }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toHaveCount(0);
  await page.locator("[data-sonner-toast]", { hasText: "Dismissed." }).getByRole("button", { name: "Undo" }).click();
  await expect(row).toHaveCount(1);

  // In the filter box the letters are typed, not shortcuts.
  await page.keyboard.press("/");
  const filter = page.getByRole("textbox", { name: "Filter by role or company" });
  await expect(filter).toBeFocused();
  await page.keyboard.type("jk");
  await expect(filter).toHaveValue("jk");
  await filter.fill("");

  await page.getByRole("button", { name: "Senior Backend Engineer" }).focus();
  await page.keyboard.press("t");
  await expect(page).toHaveURL(/\/preview\/tailor/);
  await context.close();
});
