import "server-only";
import { count, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";

export async function upsertUserOnSignIn(u: {
  email: string;
  name?: string | null;
  image?: string | null;
}): Promise<string> {
  const email = u.email.trim().toLowerCase();
  const [row] = await db
    .insert(schema.users)
    .values({ email, name: u.name ?? null, image: u.image ?? null })
    .onConflictDoUpdate({ target: schema.users.email, set: { name: u.name ?? null, image: u.image ?? null } })
    .returning({ id: schema.users.id });
  return row.id;
}

/** For the open sign-in cap: whether this email has an account, and how many accounts there are. */
export async function accountState(email: string): Promise<{ exists: boolean; count: number }> {
  const [found] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, email.trim().toLowerCase()));
  const [{ n }] = await db.select({ n: count() }).from(schema.users);
  return { exists: Boolean(found), count: n };
}

/** A deleted account's session cookie can outlive it; such a session is treated as signed out. */
export async function userExists(id: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const [row] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, id));
  return Boolean(row);
}

/**
 * Deletes the account and everything stored about him: sources (CV files),
 * profile versions, preferences, matches, tailorings and the cached model
 * answers his calls wrote (all ON DELETE CASCADE). Jobs and companies are
 * shared and stay.
 */
export async function deleteUser(id: string): Promise<void> {
  await db.delete(schema.users).where(eq(schema.users.id, id));
}
