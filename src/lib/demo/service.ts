import "server-only";
import { and, count, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { allowance, clientIp, dayOf, demoLimits, liveAllowed, visitorId, type DemoAllowance } from "./limits";

/** HMAC secret for visitor ids; any server secret works, it only needs to stay private. */
function visitorSecret(): string {
  return process.env.KEYS_SECRET || process.env.AUTH_SECRET || "ourjob-local-development";
}

export type DemoAccess = { live: false; reason: "region" | "off" } | ({ live: true } & DemoAllowance);

/** Whether this request may run the demo live, and how many runs are left. */
export async function demoAccess(headers: Headers, now = new Date()): Promise<DemoAccess & { visitor: string }> {
  const visitor = visitorId(clientIp(headers), now, visitorSecret());
  if (!process.env.GEMINI_API_KEY && process.env.LLM_PROVIDER !== "mock") return { live: false, reason: "off", visitor };
  if (!liveAllowed(headers.get("x-vercel-ip-country"), !!process.env.VERCEL)) {
    return { live: false, reason: "region", visitor };
  }
  const since = new Date(`${dayOf(now)}T00:00:00Z`);
  const [[day], [mine]] = await Promise.all([
    db.select({ n: count() }).from(schema.demoRuns).where(gte(schema.demoRuns.createdAt, since)),
    db
      .select({ n: count() })
      .from(schema.demoRuns)
      .where(and(gte(schema.demoRuns.createdAt, since), eq(schema.demoRuns.visitor, visitor))),
  ]);
  return { live: true, ...allowance({ day: day.n, visitor: mine.n }, demoLimits()), visitor };
}

/** Counts a live run before it starts, so a run that fails still counts. Drops rows older than 2 days. */
export async function recordDemoRun(visitor: string, now = new Date()): Promise<void> {
  await db.insert(schema.demoRuns).values({ visitor, createdAt: now });
  await db.delete(schema.demoRuns).where(lt(schema.demoRuns.createdAt, new Date(now.getTime() - 2 * 86_400_000)));
}
