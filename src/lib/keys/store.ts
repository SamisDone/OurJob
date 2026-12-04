import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/profile/store";
import { decryptKey, encryptKey, keyHint } from "./crypto";

export type KeyStatus = { saved: false } | { saved: true; hint: string; addedAt: string | null };

/** What Settings shows: whether a key is saved and its last 4 characters. Never the key. */
export async function getKeyStatus(db: Db, userId: string): Promise<KeyStatus> {
  const [row] = await db
    .select({ enc: schema.users.geminiKeyEnc, hint: schema.users.geminiKeyHint, at: schema.users.geminiKeyAddedAt })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  if (!row?.enc) return { saved: false };
  return { saved: true, hint: row.hint ?? "", addedAt: row.at?.toISOString() ?? null };
}

/**
 * His key in plain text, for a model call on the server, or null when none is
 * saved. A key that no longer decrypts (KEYS_SECRET changed) counts as none,
 * so he is asked to add it again instead of seeing a server error.
 */
export async function getUserKey(db: Db, userId: string, secret?: string): Promise<string | null> {
  const [row] = await db
    .select({ enc: schema.users.geminiKeyEnc })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  if (!row?.enc) return null;
  try {
    return decryptKey(row.enc, secret);
  } catch {
    console.error("[keys] a saved key did not decrypt; KEYS_SECRET may have changed");
    return null;
  }
}

export async function saveUserKey(db: Db, userId: string, plain: string, now = new Date()): Promise<KeyStatus> {
  await db
    .update(schema.users)
    .set({ geminiKeyEnc: encryptKey(plain), geminiKeyHint: keyHint(plain), geminiKeyAddedAt: now })
    .where(eq(schema.users.id, userId));
  return { saved: true, hint: keyHint(plain), addedAt: now.toISOString() };
}

export async function removeUserKey(db: Db, userId: string): Promise<KeyStatus> {
  await db
    .update(schema.users)
    .set({ geminiKeyEnc: null, geminiKeyHint: null, geminiKeyAddedAt: null })
    .where(eq(schema.users.id, userId));
  return { saved: false };
}
