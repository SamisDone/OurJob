import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { boardsInApplyLinks, slugMatchesCompany, trackDiscoveredBoards } from "@/lib/pipeline/discover";
import type { Db } from "@/lib/profile/store";
import type { NormalizedJob } from "@/lib/sources/types";

const job = (over: Partial<NormalizedJob>): NormalizedJob => ({
  source: "hackernews",
  tier: 2,
  sourceJobId: "1",
  companyName: "Acme",
  title: "Backend Engineer",
  descriptionHtml: "",
  descriptionText: "",
  applyUrl: "https://news.ycombinator.com/item?id=1",
  canonicalUrl: "https://news.ycombinator.com/item?id=1",
  locationRaw: "Remote",
  workplace: "remote",
  remoteScope: { kind: "worldwide", confidence: "parsed" },
  postedAtSource: "source_field",
  ...over,
});

describe("boardsInApplyLinks", () => {
  it("finds each board once, skips company-direct jobs and links that name no board", () => {
    const found = boardsInApplyLinks([
      job({ companyName: "Grist Labs", applyUrl: "https://jobs.ashbyhq.com/grist/123" }),
      job({ companyName: "Grist Labs", applyUrl: "https://jobs.ashbyhq.com/Grist/456", sourceJobId: "2" }),
      job({ source: "remoteok", companyName: "Bolt", applyUrl: "https://jobs.lever.co/bolt/9" }),
      job({ source: "greenhouse", tier: 1, applyUrl: "https://boards.greenhouse.io/gitlab/jobs/1" }),
      job({ applyUrl: "https://acme.com/careers" }),
    ]);
    expect(found).toEqual([
      { board: { ats: "ashby", slug: "grist" }, company: "Grist Labs", via: "hn" },
      { board: { ats: "lever", slug: "bolt" }, company: "Bolt", via: "board_apply_link" },
    ]);
  });
});

describe("slugMatchesCompany", () => {
  it.each([
    ["novacredit", "Nova Credit", true],
    ["spruceid", "SpruceID", true],
    ["oscilar", "Oscilar.com", true],
    ["Jitterbit", "Jitterbit", true],
    ["tjm-labs-1", "TJM Labs", true],
    ["grist", "Grist Labs", true],
    ["Pear-VC", "Phaselaw", false],
    ["acme", "Bolt", false],
  ])("%s for %s: %s", (slug, company, ok) => {
    expect(slugMatchesCompany(slug, company)).toBe(ok);
  });

  it("skips a shared board posting for another company", () => {
    expect(
      boardsInApplyLinks([job({ companyName: "Phaselaw", applyUrl: "https://jobs.ashbyhq.com/Pear-VC/1" })]),
    ).toEqual([]);
  });
});

describe("trackDiscoveredBoards", () => {
  let db: Db;
  beforeAll(async () => {
    const pg = drizzle(new PGlite(), { schema });
    await migrate(pg, { migrationsFolder: "./drizzle" });
    db = pg as unknown as Db;
    await pg.insert(schema.companies).values([
      { name: "GitLab", normalizedName: "gitlab", discoveredVia: "seed", atsType: "greenhouse", atsSlug: "gitlab" },
      // Known from a job board, with no board yet.
      { name: "Bolt", normalizedName: "bolt", discoveredVia: "aggregator" },
      // Already tracked on another ATS.
      { name: "Linear", normalizedName: "linear", discoveredVia: "seed", atsType: "ashby", atsSlug: "linear" },
    ]);
  });

  it("adds new boards unconfirmed, gives a known company its board, and leaves tracked ones alone", async () => {
    const added = await trackDiscoveredBoards(
      db,
      [
        { board: { ats: "greenhouse", slug: "GitLab" }, company: "GitLab", via: "hn" },
        { board: { ats: "lever", slug: "bolt" }, company: "Bolt", via: "board_apply_link" },
        { board: { ats: "lever", slug: "linear-app" }, company: "Linear", via: "hn" },
        { board: { ats: "ashby", slug: "grist" }, company: "Grist Labs", via: "hn" },
      ],
      10,
    );
    expect(added).toBe(2);
    const rows = await db.select().from(schema.companies);
    const by = (n: string) => rows.find((r) => r.normalizedName === n)!;
    expect(by("bolt")).toMatchObject({
      atsType: "lever",
      atsSlug: "bolt",
      atsVerified: false,
      discoveredVia: "aggregator",
    });
    expect(by("grist labs")).toMatchObject({
      atsType: "ashby",
      atsSlug: "grist",
      atsVerified: false,
      discoveredVia: "hn",
    });
    expect(by("linear")).toMatchObject({ atsType: "ashby", atsSlug: "linear" });
    expect(rows.filter((r) => r.atsType === "greenhouse")).toHaveLength(1);
  });

  it("stops at the limit", async () => {
    const added = await trackDiscoveredBoards(
      db,
      [
        { board: { ats: "workable", slug: "one" }, company: "One Co", via: "hn" },
        { board: { ats: "workable", slug: "two" }, company: "Two Co", via: "hn" },
      ],
      1,
    );
    expect(added).toBe(1);
    const [two] = await db.select().from(schema.companies).where(eq(schema.companies.normalizedName, "two co"));
    expect(two).toBeUndefined();
  });
});
