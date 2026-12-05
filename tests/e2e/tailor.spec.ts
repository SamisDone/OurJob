import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { SHELL_USERS, signInAs } from "./helpers";

/**
 * Paste a job post, watch the three steps, get the saved result. The mock
 * model answers from tests/fixtures/llm/p2-job and p3-tailor (the fictional
 * Lumen Labs post and Nadia Chowdhury), each after LLM_MOCK_DELAY_MS.
 */
const JD = readFileSync("tests/fixtures/jds/01-lumen-backend.txt", "utf8");

test("tailoring shows the three steps and opens the saved result", async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  await page.goto("/tailor");

  await page.getByLabel("Job post").fill(JD);
  // Other tests tailor the same post, so cached model answers can finish every step in a moment. Hold the
  // request until the steps are checked; the stream test below checks the stages arrive in order.
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/tailor", async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole("button", { name: "Tailor my CV" }).click();

  const steps = page.getByRole("listitem");
  await expect(steps.filter({ hasText: "Reading the job, in progress" })).toBeVisible();
  await expect(steps.filter({ hasText: "Tailoring your CV" })).toBeVisible();
  await expect(steps.filter({ hasText: "Checking every fact against your profile" })).toBeVisible();
  release();

  await expect(page).toHaveURL(/\/tailor\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByText("Senior Backend Engineer").first()).toBeVisible();
  await expect(page.getByText("Estimated ATS match")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Preview" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open in Overleaf" }).first()).toBeVisible();
  // The CV may scroll inside its frame on phones; the page itself never scrolls sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // It is saved: the tailor page lists it under Recent.
  await page.goto("/tailor");
  await expect(page.getByRole("heading", { name: "Recent" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Senior Backend Engineer at Lumen Labs/ }).first()).toBeVisible();
});

test("the tailoring stream reports reading, tailoring and checking, then the saved id", async ({
  context,
  baseURL,
}, info) => {
  test.skip(info.project.name !== "desktop", "Same API on every device.");
  test.setTimeout(60_000);
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  // Playwright cannot read a streamed body in the browser; the request API gets all of it.
  const res = await context.request.post("/api/tailor", { data: { jd: JD } });
  expect(res.ok()).toBe(true);
  const events = (await res.text())
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { type: string; stage?: string; id?: string });
  expect(events.filter((e) => e.type === "stage").map((e) => e.stage)).toEqual(["reading", "tailoring", "checking"]);
  expect(events.at(-1)).toMatchObject({ type: "done", id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
});

test("tailoring never spins forever: a silent server or a closed stream ends in an error with Try again", async ({
  page,
  context,
  baseURL,
}, info) => {
  test.skip(info.project.name !== "desktop", "Same screen on phones; this checks timing.");
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  await page.clock.install();

  // 1. The server never answers (a killed function, a hung model request).
  await page.route("**/api/tailor", () => new Promise(() => {}));
  await page.goto("/tailor");
  await page.getByLabel("Job post").fill(JD);
  await page.getByRole("button", { name: "Tailor my CV" }).click();
  await expect(page.getByText("Reading the job, in progress")).toBeVisible();
  await page.clock.fastForward(101_000);
  const alert = page.getByRole("alert").filter({ hasText: "The CV was not tailored." });
  await expect(alert).toContainText("took too long and was stopped");
  await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
  // The post he pasted is still there.
  await expect(page.getByLabel("Job post")).toHaveValue(JD);

  // 2. The stream closes after a step, with no result and no error line.
  await page.unroute("**/api/tailor");
  await page.route("**/api/tailor", (route) =>
    route.fulfill({ status: 200, contentType: "application/x-ndjson", body: '{"type":"stage","stage":"reading"}\n' }),
  );
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The CV was not tailored." })).toContainText(
    "connection closed before the CV was ready",
  );
});

/** A saved tailoring for this person, made through the API (faster than the paste screen). */
async function tailored(context: import("@playwright/test").BrowserContext): Promise<string> {
  const res = await context.request.post("/api/tailor", { data: { jd: JD } });
  const done = (await res.text())
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { type: string; id?: string; error?: string })
    .at(-1);
  expect(done, JSON.stringify(done)).toMatchObject({ type: "done" });
  return done!.id!;
}

test("a bullet can be reworded; wording that adds a number is refused with the reason", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(60_000);
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  await page.goto(`/tailor/${await tailored(context)}`);

  await page.getByRole("tab", { name: "Edit" }).click();
  await page.getByRole("button", { name: /^Edit: / }).first().click();
  const box = page.getByLabel("Bullet text");
  const original = await box.inputValue();

  await box.fill(`${original.replace(/\.$/, "")} for 9,999 customers.`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const refused = page.getByRole("alert").filter({ hasText: "This wording was not saved." });
  await expect(refused).toContainText("9,999");

  const shorter = `${original.split(" ").slice(0, 8).join(" ").replace(/[,;:]$/, "")}.`;
  await box.fill(shorter);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved. The LaTeX and the score are updated.")).toBeVisible();
  await expect(page.getByRole("button", { name: `Edit: ${shorter}` })).toBeVisible();
  await page.getByRole("tab", { name: "LaTeX" }).click();
  await expect(page.getByText(shorter.split(" ").slice(0, 3).join(" ")).first()).toBeVisible();
});

test("Not for this job hides a missing keyword on this CV, and it can be shown again", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(60_000);
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  await page.goto(`/tailor/${await tailored(context)}`);

  await page.getByRole("button", { name: "OpenTelemetry: missing. Options" }).click();
  const stored = page.waitForResponse((r) => r.url().includes("/api/tailor/") && r.request().method() === "PATCH");
  await page.getByRole("menuitem", { name: "Not for this job" }).click();
  expect((await stored).ok()).toBe(true);
  await expect(page.getByText("Hidden for this job: OpenTelemetry.")).toBeVisible();
  await expect(page.getByRole("button", { name: "OpenTelemetry: missing. Options" })).toHaveCount(0);

  // Saved with the CV.
  await page.reload();
  // Inside #main: while a page streams in, React keeps a hidden copy of it elsewhere in <body>.
  const main = page.locator("#main");
  await expect(main.getByText("Hidden for this job: OpenTelemetry.")).toBeVisible();
  await main.getByRole("button", { name: "Show it again" }).click();
  await expect(main.getByRole("button", { name: "OpenTelemetry: missing. Options" })).toBeVisible();
});

test("Tailor again with other options makes a new CV for the same post", async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  const user = SHELL_USERS.confirmed;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  const first = await tailored(context);
  await page.goto(`/tailor/${first}`);

  await page.getByRole("button", { name: "Tailor again" }).click();
  const dialog = page.getByRole("dialog", { name: "Tailor again" });
  await dialog.getByRole("radio", { name: "2 pages" }).click();
  await dialog.getByRole("radio", { name: "Detailed" }).click();
  await dialog.getByLabel("Emphasis (optional)").fill("Lead with projects");
  await dialog.getByRole("button", { name: "Tailor again" }).click();

  await expect(page.getByText("Reading the job, in progress")).toBeVisible();
  await expect(page).toHaveURL(/\/tailor\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page).not.toHaveURL(new RegExp(first), { timeout: 30_000 });
  await expect(page.getByText("Estimated ATS match")).toBeVisible();
  // The new CV remembers the options.
  await page.getByRole("button", { name: "Tailor again" }).click();
  await expect(page.getByRole("dialog").getByRole("radio", { name: "2 pages" })).toBeChecked();
  await expect(page.getByRole("dialog").getByLabel("Emphasis (optional)")).toHaveValue("Lead with projects");
});

test("I have this adds the keyword to the profile with where it was used, then tailors again", async ({
  page,
  context,
  baseURL,
}, info) => {
  test.skip(info.project.name !== "desktop", "Changes the profile; one run is enough.");
  test.setTimeout(90_000);
  const user = SHELL_USERS.editor;
  await signInAs(context, baseURL!, user.email, user.name, user.id);
  const first = await tailored(context);
  await page.goto(`/tailor/${first}`);

  await page.getByRole("button", { name: "GraphQL: missing. Options" }).click();
  await page.getByRole("menuitem", { name: "I have this" }).click();
  const sheet = page.getByRole("dialog", { name: "Where have you used GraphQL?" });
  const add = sheet.getByRole("button", { name: "Add and tailor again" });
  await expect(add).toBeDisabled();
  await sheet.getByLabel("Role or project").click();
  await page.getByRole("option", { name: /Taka Pay/ }).click();
  await sheet.getByLabel("What you did with it").fill("Built the GraphQL gateway for the merchant dashboard.");
  await add.click();

  await expect(page.getByText("Added GraphQL to your profile.")).toBeVisible();
  await expect(page).toHaveURL(/\/tailor\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page).not.toHaveURL(new RegExp(first), { timeout: 30_000 });
  await expect(page.getByRole("list", { name: "Matched keywords" })).toContainText("GraphQL");
  await expect(page.getByRole("list", { name: "Missing keywords" })).not.toContainText("GraphQL");

  // His line is in his profile, marked as added by him.
  await page.goto("/profile");
  await expect(page.getByText("Built the GraphQL gateway for the merchant dashboard.")).toBeVisible();
});
