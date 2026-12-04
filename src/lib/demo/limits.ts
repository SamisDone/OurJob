import { createHmac } from "node:crypto";

/**
 * The public demo tailors the fictional Nadia Chowdhury profile to a pasted
 * job post on the deployment's free Gemini key. Gemini's terms (Additional
 * Terms, effective 2026-03-23) require the paid tier for apps used in the
 * European Economic Area, Switzerland or the United Kingdom, so visitors from
 * there see the saved examples instead of a live run.
 */
const EEA = [
  // EU
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU",
  "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  // EEA outside the EU
  "IS", "LI", "NO",
];
const PAID_ONLY = new Set([...EEA, "CH", "GB"]);

/**
 * Whether a live demo run may serve this visitor. On Vercel the country comes
 * from x-vercel-ip-country (ISO 3166-1 two-letter code, vercel.com/docs/headers/request-headers,
 * checked 2026-12-05); when it is missing there, the visitor gets the examples.
 * Outside Vercel (local development) there is no header and live runs are on.
 */
export function liveAllowed(country: string | null | undefined, onVercel: boolean): boolean {
  const c = country?.trim().toUpperCase();
  if (!c) return !onVercel;
  return !PAID_ONLY.has(c);
}

export type DemoLimits = { perVisitor: number; perDay: number };

type LimitEnv = { DEMO_PER_VISITOR?: string; DEMO_DAILY_LIMIT?: string };

export function demoLimits(env: LimitEnv = process.env as LimitEnv): DemoLimits {
  const n = (raw: string | undefined, d: number) => {
    // An empty value (DEMO_DAILY_LIMIT= in .env) means the default, not 0.
    if (!raw?.trim()) return d;
    const v = Number(raw);
    return Number.isInteger(v) && v >= 0 ? v : d;
  };
  return { perVisitor: n(env.DEMO_PER_VISITOR, 3), perDay: n(env.DEMO_DAILY_LIMIT, 40) };
}

/** UTC day, for the daily limits and the visitor hash. */
export function dayOf(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * A visitor id that cannot be turned back into an IP address and changes
 * every day: HMAC of the day and the IP with a server secret.
 */
export function visitorId(ip: string, now: Date, secret: string): string {
  return createHmac("sha256", secret).update(`${dayOf(now)}|${ip}`).digest("base64url").slice(0, 22);
}

/** The client's IP as Vercel passes it (the first address in x-forwarded-for). */
export function clientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export type DemoAllowance =
  | { ok: true; left: number }
  | { ok: false; reason: "visitor" | "day"; message: string };

/** What a visitor may still do today, given today's counts. */
export function allowance(counts: { visitor: number; day: number }, limits: DemoLimits): DemoAllowance {
  if (counts.day >= limits.perDay) {
    return {
      ok: false,
      reason: "day",
      message: "The demo's live runs for today are used up. Open one of the examples, or come back tomorrow.",
    };
  }
  if (counts.visitor >= limits.perVisitor) {
    return {
      ok: false,
      reason: "visitor",
      message: `You have used today's ${limits.perVisitor} live runs. Open one of the examples, or sign in to tailor your own CV.`,
    };
  }
  return { ok: true, left: Math.min(limits.perVisitor - counts.visitor, limits.perDay - counts.day) };
}
