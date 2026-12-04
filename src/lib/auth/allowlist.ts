/**
 * Who may sign in.
 *
 * ALLOWED_EMAILS is a comma separated list set by the owner in env, never in
 * code. These people are the deployment's owners: they can always sign in,
 * and only they can start a search run from the app.
 *
 * OPEN_SIGN_IN=1 also lets any verified Google account sign in, up to
 * MAX_USERS accounts in all (default 50), so a free database and the daily
 * run stay within their limits. Every person uses their own Gemini key.
 */
export function parseAllowedEmails(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(/[,\s;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes("@")),
  );
}

export function isAllowedEmail(
  email: string | null | undefined,
  raw: string | undefined = process.env.ALLOWED_EMAILS,
): boolean {
  if (!email) return false;
  return parseAllowedEmails(raw).has(email.trim().toLowerCase());
}

/** Owners: the people on ALLOWED_EMAILS. */
export const isOwnerEmail = isAllowedEmail;

export function openSignIn(raw: string | undefined = process.env.OPEN_SIGN_IN): boolean {
  return /^(1|true|yes|on)$/i.test((raw ?? "").trim());
}

export function maxUsers(raw: string | undefined = process.env.MAX_USERS): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 50;
}

type Env = { ALLOWED_EMAILS?: string; OPEN_SIGN_IN?: string; MAX_USERS?: string };

/**
 * Whether a signed-in email may use the app. With open sign-in, anyone who
 * got through sign-in (where the account cap is checked) may.
 */
export function mayUseApp(email: string | null | undefined, env: Env = process.env as Env): boolean {
  if (!email) return false;
  return openSignIn(env.OPEN_SIGN_IN) || isAllowedEmail(email, env.ALLOWED_EMAILS);
}

export type SignInDecision = "allow" | "not_allowed" | "full";

/** The sign-in decision, given whether the account exists and how many accounts there are. */
export function signInDecision(
  email: string,
  account: { exists: boolean; count: number },
  env: Env = process.env as Env,
): SignInDecision {
  if (isAllowedEmail(email, env.ALLOWED_EMAILS)) return "allow";
  if (!openSignIn(env.OPEN_SIGN_IN)) return "not_allowed";
  if (account.exists) return "allow";
  return account.count < maxUsers(env.MAX_USERS) ? "allow" : "full";
}
