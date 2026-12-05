import { test, type Page } from "@playwright/test";
import { SHELL_USERS, signInAs } from "./helpers";

/**
 * The README screenshots in docs/screenshots/. Not part of the normal suite:
 * README_SHOTS=1 pnpm exec playwright test tests/e2e/readme-shots.spec.ts --project=desktop --workers=1
 * Only preview routes, so every person and company shown is fictional.
 */
const out = "docs/screenshots";

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

const shots: { name: string; path: string; theme: "light" | "dark"; width: number }[] = [
  { name: "today", path: "/preview/today", theme: "light", width: 1440 },
  { name: "tailor", path: "/preview/tailor", theme: "light", width: 1440 },
  { name: "tracker", path: "/preview/tracker", theme: "dark", width: 1440 },
  { name: "companies", path: "/preview/companies", theme: "light", width: 1440 },
  { name: "today-phone", path: "/preview/today", theme: "dark", width: 390 },
];

for (const s of shots) {
  test(`README screenshot: ${s.name}`, async ({ browser, baseURL }, info) => {
    test.skip(!process.env.README_SHOTS || info.project.name !== "desktop", "Set README_SHOTS=1 to take them.");
    const phone = s.width < 600;
    const context = await browser.newContext({
      viewport: { width: s.width, height: phone ? 844 : 900 },
      colorScheme: s.theme,
      deviceScaleFactor: phone ? 2 : 1,
    });
    const user = SHELL_USERS.confirmed;
    await signInAs(context, baseURL!, user.email, user.name, user.id);
    const page = await context.newPage();
    await page.goto(s.path);
    await settle(page);
    await page.screenshot({ path: `${out}/${s.name}.png` });
    await context.close();
  });
}
