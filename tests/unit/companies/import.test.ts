import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import { importDirectory } from "@/lib/companies/import";
import { frontmatter, parseDirectory, type DirectoryCompany } from "@/lib/companies/remoteintech";
import type { SiteBoard } from "@/lib/companies/site-detect";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/profile/store";

describe("parseDirectory", () => {
  it("reads the company files of a real directory tarball and skips the rest", () => {
    const tgz = readFileSync("tests/fixtures/companies/remoteintech-sample.tgz");
    expect(parseDirectory(tgz).sort((a, b) => a.slug.localeCompare(b.slug))).toEqual([
      {
        name: "37signals",
        slug: "37signals",
        website: "https://37signals.com",
        careersUrl: null,
        region: "worldwide",
        remotePolicy: "fully-remote",
      },
      {
        name: "Anomali",
        slug: "anomali",
        website: "https://www.anomali.com/company/careers",
        careersUrl: "https://jobs.lever.co/anomali",
        region: "americas",
        remotePolicy: "remote-friendly",
      },
      {
        name: "Art & Logic",
        slug: "art-and-logic",
        website: "https://artandlogic.com",
        careersUrl: "https://artandlogic.com/careers/",
        region: "americas",
        remotePolicy: "hybrid",
      },
    ]);
  });
});

describe("frontmatter", () => {
  it("reads quoted and plain values and skips lists", () => {
    expect(
      frontmatter(
        `---\ntitle: "Say \\"hi\\""\nname: 'It''s'\nwebsite: https://a.com\ntechnologies:\n  - go\n---\n## Body`,
      ),
    ).toEqual({ title: 'Say "hi"', name: "It's", website: "https://a.com" });
  });

  it("is empty without a frontmatter block", () => {
    expect(frontmatter("## Company blurb")).toEqual({});
  });
});

const company = (name: string, over: Partial<DirectoryCompany> = {}): DirectoryCompany => ({
  name,
  slug: name.toLowerCase(),
  website: `https://${name.toLowerCase()}.com`,
  careersUrl: null,
  region: "worldwide",
  remotePolicy: "fully-remote",
  ...over,
});

describe("importDirectory", () => {
  let db: Db;
  beforeAll(async () => {
    const pg = drizzle(new PGlite(), { schema });
    await migrate(pg, { migrationsFolder: "./drizzle" });
    db = pg as unknown as Db;
    await pg.insert(schema.companies).values([
      { name: "GitLab", normalizedName: "gitlab", discoveredVia: "seed", atsType: "greenhouse", atsSlug: "gitlab" },
      { name: "Bolt", normalizedName: "bolt", discoveredVia: "aggregator" },
      { name: "Quiet", normalizedName: "quiet", discoveredVia: "remoteintech" },
    ]);
  });

  const boards: Record<string, SiteBoard> = {
    Bolt: { board: { ats: "lever", slug: "bolt" }, via: "page", verified: true, evidence: "https://bolt.com/careers", openRoles: 3 },
    Nova: { board: { ats: "ashby", slug: "nova" }, via: "probe", verified: true, evidence: "ashby:nova", openRoles: 3 },
    Echo: { board: { ats: "greenhouse", slug: "echo" }, via: "probe", verified: false, evidence: "greenhouse:echo", openRoles: 3 },
    Copycat: { board: { ats: "greenhouse", slug: "gitlab" }, via: "page", verified: true, evidence: "x", openRoles: 3 },
  };

  it("adds new companies with confirmed boards, fills in known ones, and skips tracked ones", async () => {
    const checked: string[] = [];
    const stats = await importDirectory(
      db,
      ["GitLab", "Bolt", "Quiet", "Nova", "Echo", "Copycat", "Plain"].map((n) => company(n)),
      {
        detect: async (c) => {
          checked.push(c.name);
          return boards[c.name] ?? null;
        },
        concurrency: 2,
      },
    );
    expect(checked.sort()).toEqual(["Bolt", "Copycat", "Echo", "Nova", "Plain"]);
    expect(stats).toMatchObject({
      inDirectory: 7,
      skipped: 2,
      checked: 5,
      added: 4,
      boards: { url: 0, page: 1, probe: 1 },
      unconfirmed: 1,
      taken: 1,
    });

    const row = async (normalizedName: string) =>
      (await db.select().from(schema.companies).where(eq(schema.companies.normalizedName, normalizedName)))[0];
    expect(await row("bolt")).toMatchObject({
      atsType: "lever",
      atsSlug: "bolt",
      atsVerified: true,
      discoveredVia: "aggregator",
      website: "https://bolt.com",
    });
    expect(await row("nova")).toMatchObject({ atsType: "ashby", discoveredVia: "remoteintech", atsVerified: true });
    expect(await row("echo")).toMatchObject({ atsType: null, discoveredVia: "remoteintech" });
    expect(await row("copycat")).toMatchObject({ atsType: null });
    expect(await row("plain")).toMatchObject({ atsType: null, website: "https://plain.com" });
  });

  it("checks companies imported without a board again only when asked", async () => {
    const detect = async (c: DirectoryCompany) =>
      c.name === "Plain"
        ? ({ board: { ats: "lever", slug: "plain" }, via: "page", verified: true, evidence: "x", openRoles: 3 } as const)
        : null;
    expect((await importDirectory(db, [company("Plain")], { detect })).checked).toBe(0);
    const again = await importDirectory(db, [company("Plain")], { detect, redetect: true });
    expect(again).toMatchObject({ checked: 1, boards: { page: 1 } });
  });

  it("writes nothing in a dry run", async () => {
    const stats = await importDirectory(db, [company("Zeta")], {
      detect: async () => ({ board: { ats: "lever", slug: "zeta" }, via: "page", verified: true, evidence: "x", openRoles: 3 }),
      dryRun: true,
    });
    expect(stats.boards.page).toBe(1);
    expect(await db.select().from(schema.companies).where(eq(schema.companies.normalizedName, "zeta"))).toEqual([]);
  });
});
