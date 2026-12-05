import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import {
  addCompany,
  CompanyError,
  guessCompanyName,
  listCompanies,
  removeCompany,
  searchCompanies,
  updateCompany,
  withHidden,
} from "@/lib/companies/manage";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/profile/store";

describe("companies data", () => {
  let db: Db;
  const ids: Record<string, string> = {};
  let userId: string;

  beforeAll(async () => {
    const pg = drizzle(new PGlite(), { schema });
    await migrate(pg, { migrationsFolder: "./drizzle" });
    db = pg as unknown as Db;
    const rows = await pg
      .insert(schema.companies)
      .values([
        { name: "Ledger Co", normalizedName: "ledger", discoveredVia: "seed", atsType: "lever", atsSlug: "ledger" },
        { name: "Bare", normalizedName: "bare", discoveredVia: "aggregator", website: "https://bare.example" },
        { name: "Saved Co", normalizedName: "saved", discoveredVia: "seed", atsType: "ashby", atsSlug: "saved" },
        { name: "Seen Co", normalizedName: "seen", discoveredVia: "seed", atsType: "ashby", atsSlug: "seen" },
      ])
      .returning({ id: schema.companies.id, name: schema.companies.name });
    for (const r of rows) ids[r.name] = r.id;
    [{ id: userId }] = await pg
      .insert(schema.users)
      .values({ email: "fern@example.com" })
      .returning({ id: schema.users.id });
    const job = (companyId: string, n: string) => ({
      companyId,
      source: "ashby",
      tier: 1,
      sourceJobId: n,
      title: "Engineer",
      normalizedTitle: "engineer",
      applyUrl: `https://jobs.ashbyhq.com/x/${n}`,
      canonicalUrl: `https://jobs.ashbyhq.com/x/${n}`,
      contentHash: n,
    });
    const jobs = await pg
      .insert(schema.jobs)
      .values([job(ids["Saved Co"], "1"), job(ids["Seen Co"], "2")])
      .returning({ id: schema.jobs.id });
    await pg.insert(schema.jobMatches).values([
      { userId, jobId: jobs[0].id, status: "saved" },
      { userId, jobId: jobs[1].id, status: "seen" },
    ]);
  });

  it("lists companies with their board page and who hid them", async () => {
    const rows = await listCompanies(db, [" ledger CO "]);
    expect(rows.map((r) => r.name)).toEqual(["Bare", "Ledger Co", "Saved Co", "Seen Co"]);
    expect(rows[0]).toMatchObject({ ats: null, boardUrl: null, openRoles: null, hiddenForYou: false });
    expect(rows[1]).toMatchObject({ ats: "Lever", boardUrl: "https://jobs.lever.co/ledger", hiddenForYou: true });
  });

  it("finds companies by every word of a search, names that start with it first", async () => {
    expect(await searchCompanies(db, "co")).toEqual([
      { id: ids["Ledger Co"], name: "Ledger Co", ats: "Lever" },
      { id: ids["Saved Co"], name: "Saved Co", ats: "Ashby" },
      { id: ids["Seen Co"], name: "Seen Co", ats: "Ashby" },
    ]);
    expect((await searchCompanies(db, "co SEEN")).map((c) => c.name)).toEqual(["Seen Co"]);
    expect((await searchCompanies(db, "bare.example")).map((c) => c.name)).toEqual(["Bare"]);
    expect((await searchCompanies(db, "seen co", 5))[0].name).toBe("Seen Co");
    expect(await searchCompanies(db, "100%")).toEqual([]);
    expect(await searchCompanies(db, "  ")).toEqual([]);
  });

  it("refuses a board that is already tracked, whatever its case", async () => {
    const add = addCompany(db, {
      name: "Other",
      website: null,
      careersUrl: null,
      board: { ats: "lever", slug: "LEDGER" },
    });
    await expect(add).rejects.toThrow("That job board is already tracked as Ledger Co.");
  });

  it("refuses a known company that already has a board", async () => {
    await expect(
      addCompany(db, { name: "ledger co", website: null, careersUrl: null, board: { ats: "ashby", slug: "ledger2" } }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("gives a known company without a board this one, keeping its website", async () => {
    const res = await addCompany(db, {
      name: "Bare",
      website: "https://other.example",
      careersUrl: "https://bare.example/jobs",
      board: { ats: "greenhouse", slug: "bare" },
    });
    expect(res).toEqual({ id: ids.Bare, added: false });
    const [row] = await db.select().from(schema.companies).where(eq(schema.companies.id, ids.Bare));
    expect(row).toMatchObject({
      atsType: "greenhouse",
      atsSlug: "bare",
      atsVerified: true,
      website: "https://bare.example",
      careersUrl: "https://bare.example/jobs",
      discoveredVia: "aggregator",
    });
  });

  it("adds a new company as found by hand, with its board confirmed", async () => {
    const res = await addCompany(db, {
      name: " Nova Labs ",
      website: "https://nova.example",
      careersUrl: null,
      board: { ats: "workable", slug: "nova-labs" },
    });
    expect(res.added).toBe(true);
    const [row] = await db.select().from(schema.companies).where(eq(schema.companies.id, res.id));
    expect(row).toMatchObject({ name: "Nova Labs", discoveredVia: "manual", atsVerified: true, paused: false });
  });

  it("starts checking a paused board again from a clean count", async () => {
    await db
      .update(schema.companies)
      .set({ paused: true, consecutiveFailures: 5 })
      .where(eq(schema.companies.id, ids["Ledger Co"]));
    await updateCompany(db, ids["Ledger Co"], { resume: true, muted: true, confirmBoard: true });
    const [row] = await db.select().from(schema.companies).where(eq(schema.companies.id, ids["Ledger Co"]));
    expect(row).toMatchObject({ paused: false, consecutiveFailures: 0, muted: true, atsVerified: true });
    await expect(updateCompany(db, "00000000-0000-4000-8000-000000000000", { muted: false })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("keeps a company someone saved a job from, and removes one whose jobs were only seen", async () => {
    await expect(removeCompany(db, ids["Saved Co"])).rejects.toBeInstanceOf(CompanyError);
    await removeCompany(db, ids["Seen Co"]);
    const left = await db.select().from(schema.companies).where(eq(schema.companies.id, ids["Seen Co"]));
    expect(left).toEqual([]);
    expect(await db.select().from(schema.jobMatches).where(eq(schema.jobMatches.userId, userId))).toHaveLength(1);
  });

  it("keeps a company someone tailored a CV for", async () => {
    const [job] = await db
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(eq(schema.jobs.companyId, ids["Saved Co"]));
    await db.update(schema.jobMatches).set({ status: "seen" }).where(eq(schema.jobMatches.jobId, job.id));
    await db.insert(schema.tailorings).values({ userId, jobId: job.id, jdRaw: "x", jdClean: "x" });
    await expect(removeCompany(db, ids["Saved Co"])).rejects.toMatchObject({ status: 409 });
  });
});

describe("withHidden", () => {
  it("adds a name once and removes it without regard to case", () => {
    expect(withHidden(["Acme"], " Bolt ", true)).toEqual(["Acme", "Bolt"]);
    expect(withHidden(["acme", "Bolt"], "ACME", true)).toEqual(["Bolt", "ACME"]);
    expect(withHidden(["acme", "Bolt"], "Acme", false)).toEqual(["Bolt"]);
  });
});

describe("guessCompanyName", () => {
  it("reads the company's own domain", () => {
    expect(guessCompanyName("https://www.acme-labs.io/careers", null)).toBe("Acme Labs");
    expect(guessCompanyName("nova.example", null)).toBe("Nova");
  });

  it("reads the board's slug when the link is the board", () => {
    expect(guessCompanyName("https://jobs.lever.co/blue_harbor", { ats: "lever", slug: "blue_harbor" })).toBe(
      "Blue Harbor",
    );
  });

  it("keeps the company's domain when its own site links to a board", () => {
    expect(guessCompanyName("https://tidewater.example/jobs", { ats: "greenhouse", slug: "tidewaterhealth" })).toBe(
      "Tidewater",
    );
  });
});
