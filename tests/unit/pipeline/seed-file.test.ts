import { describe, expect, it } from "vitest";
import { loadSeed } from "@/lib/pipeline/seed";

/** data/companies.seed.json stays valid as people add companies (CONTRIBUTING.md). */
describe("companies.seed.json", () => {
  const seed = loadSeed();

  it("parses", () => {
    expect(seed.length).toBeGreaterThan(0);
  });

  it("has no company or board twice", () => {
    const names = seed.map((c) => c.name.toLowerCase());
    const boards = seed.map((c) => `${c.ats}:${c.slug.toLowerCase()}`);
    expect(names.length - new Set(names).size).toBe(0);
    expect(boards.length - new Set(boards).size).toBe(0);
  });

  it("is in alphabetical order", () => {
    const names = seed.map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
  });
});
