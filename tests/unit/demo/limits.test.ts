import { describe, expect, it } from "vitest";
import { allowance, clientIp, demoLimits, liveAllowed, visitorId } from "@/lib/demo/limits";
import { DEMO_PROFILE } from "@/lib/demo/tailor";
import { DEMO_EXAMPLES } from "@/lib/demo/examples";

describe("liveAllowed", () => {
  it("keeps EEA, Swiss and UK visitors on the examples", () => {
    for (const c of ["DE", "fr", "IE", "NO", "IS", "LI", "CH", "GB"]) expect(liveAllowed(c, true)).toBe(false);
  });
  it("lets other countries run live", () => {
    for (const c of ["BD", "US", "IN", "CA", "AU"]) expect(liveAllowed(c, true)).toBe(true);
  });
  it("is cautious on Vercel when the country is unknown, open in local development", () => {
    expect(liveAllowed(null, true)).toBe(false);
    expect(liveAllowed(undefined, false)).toBe(true);
  });
});

describe("demo limits", () => {
  it("defaults to 3 a visitor and 40 a day; an empty value is the default", () => {
    expect(demoLimits({})).toEqual({ perVisitor: 3, perDay: 40 });
    expect(demoLimits({ DEMO_PER_VISITOR: "", DEMO_DAILY_LIMIT: " " })).toEqual({ perVisitor: 3, perDay: 40 });
    expect(demoLimits({ DEMO_PER_VISITOR: "5", DEMO_DAILY_LIMIT: "0" })).toEqual({ perVisitor: 5, perDay: 0 });
  });
  it("stops a visitor at their limit and everyone at the daily one", () => {
    const l = { perVisitor: 3, perDay: 40 };
    expect(allowance({ visitor: 0, day: 0 }, l)).toEqual({ ok: true, left: 3 });
    expect(allowance({ visitor: 2, day: 39 }, l)).toEqual({ ok: true, left: 1 });
    expect(allowance({ visitor: 3, day: 3 }, l)).toMatchObject({ ok: false, reason: "visitor" });
    expect(allowance({ visitor: 0, day: 40 }, l)).toMatchObject({ ok: false, reason: "day" });
  });
});

describe("visitorId", () => {
  const secret = "s".repeat(32);
  const day1 = new Date("2026-12-05T10:00:00Z");
  it("is stable within a day, changes the next day, and never contains the IP", () => {
    const a = visitorId("203.0.113.7", day1, secret);
    expect(visitorId("203.0.113.7", new Date("2026-12-05T23:59:00Z"), secret)).toBe(a);
    expect(visitorId("203.0.113.7", new Date("2026-12-06T00:01:00Z"), secret)).not.toBe(a);
    expect(visitorId("203.0.113.8", day1, secret)).not.toBe(a);
    expect(a).not.toContain("203");
  });
  it("reads the first forwarded address", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("demo data", () => {
  it("uses the fictional profile only", () => {
    expect(DEMO_PROFILE.basics.name).toBe("Nadia Chowdhury");
    expect(DEMO_PROFILE.basics.email).toMatch(/@example\.com$/);
  });
  it("ships three examples with LaTeX, a score and no em dashes", () => {
    expect(DEMO_EXAMPLES).toHaveLength(3);
    for (const e of DEMO_EXAMPLES) {
      expect(e.result.latex).toContain("\\begin{document}");
      expect(e.result.score).toBeGreaterThan(0);
      expect(JSON.stringify(e)).not.toContain("—");
    }
  });
});
