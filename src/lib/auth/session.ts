import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { mayUseApp } from "./allowlist";
import { userExists } from "./users";

export type SessionUser = { id: string; email: string; name: string | null; image: string | null };

/**
 * The signed-in person, or null. A session whose account was deleted counts
 * as signed out: its cookie can outlive the account.
 */
export async function currentUser(): Promise<SessionUser | null> {
  const session = await auth();
  const email = session?.user?.email;
  if (!session?.user?.id || !email || !mayUseApp(email)) return null;
  if (!(await userExists(session.user.id))) return null;
  return { id: session.user.id, email, name: session.user.name ?? null, image: session.user.image ?? null };
}

/**
 * Data access layer entry: every server component, action and route handler
 * that touches user data calls this, even though the proxy also checks.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect("/sign-in");
  return user;
}
