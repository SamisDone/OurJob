import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { loadWellKnown, markWellKnown } from "@/lib/pipeline/seed";
import type { Db } from "@/lib/profile/store";

describe("markWellKnown", () => {
  it("flags listed companies however they were found, unflags one taken off the list, and changes nothing twice", async () => {
    const pg = drizzle(new PGlite(), { schema });
    await migrate(pg, { migrationsFolder: "./drizzle" });
    const db = pg as unknown as Db;
    await pg.insert(schema.companies).values([
      { name: "Stripe", normalizedName: "stripe", discoveredVia: "aggregator" },
      { name: "Docker", normalizedName: "docker", discoveredVia: "remoteintech" },
      { name: "Was Famous", normalizedName: "was famous", discoveredVia: "seed", isWellKnown: true },
      { name: "Quiet Co", normalizedName: "quiet", discoveredVia: "manual" },
    ]);
    const list = loadWellKnown();
    expect(list.has("stripe") && list.has("docker")).toBe(true);
    expect(await markWellKnown(db, list)).toBe(3);
    const flags = Object.fromEntries(
      (await pg.select().from(schema.companies)).map((c) => [c.normalizedName, c.isWellKnown]),
    );
    expect(flags).toEqual({ stripe: true, docker: true, "was famous": false, quiet: false });
    expect(await markWellKnown(db, list)).toBe(0);
    expect(await markWellKnown(db, new Set())).toBe(2);
  });
});
