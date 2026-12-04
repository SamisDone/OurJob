import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

/**
 * Each person's Gemini key is stored encrypted with AES-256-GCM. The 32-byte
 * key comes from KEYS_SECRET through HKDF, so any long random string works
 * (`openssl rand -base64 32`). Stored form: "v1.<iv>.<tag>.<ciphertext>",
 * base64url parts. Plain node:crypto, so the daily script can use it too.
 */

const VERSION = "v1";

export class KeysSecretMissing extends Error {
  constructor() {
    super("KEYS_SECRET is not set. Add it to the deployment's environment to save Gemini keys.");
    this.name = "KeysSecretMissing";
  }
}

function derive(secret: string): Buffer {
  if (secret.length < 16) throw new KeysSecretMissing();
  return Buffer.from(hkdfSync("sha256", secret, "ourjob", "gemini-key-v1", 32));
}

function secretOf(secret?: string): string {
  const s = secret ?? process.env.KEYS_SECRET ?? "";
  if (!s) throw new KeysSecretMissing();
  return s;
}

export function encryptKey(plain: string, secret?: string): string {
  const key = derive(secretOf(secret));
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv, tag, body].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** Throws when the value was changed or KEYS_SECRET is not the one it was saved with. */
export function decryptKey(stored: string, secret?: string): string {
  const [version, iv, tag, body] = stored.split(".");
  if (version !== VERSION || !iv || !tag || !body) throw new Error("Unknown key format.");
  const decipher = createDecipheriv("aes-256-gcm", derive(secretOf(secret)), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}

/** Last 4 characters, enough to recognise the key without revealing it. */
export function keyHint(plain: string): string {
  return plain.slice(-4);
}

/**
 * Only a shape check, to catch a pasted wrong thing early; the real check is
 * one request to Google (verifyGeminiKey). Older AI Studio keys are 39
 * characters starting with "AIza"; newer ones start with "AQ." and contain
 * dots (53 characters, seen 2026-12-05). So: one token of letters, digits,
 * "_", "-" and ".", 30 to 120 long.
 */
export function normalizeKey(raw: string): string | null {
  const k = raw.trim().replace(/^["']|["']$/g, "");
  return /^[A-Za-z0-9_.-]{30,120}$/.test(k) ? k : null;
}

/** A short id for a key, for in-memory maps; never logged with the key. */
export function keyId(plain: string): string {
  return createHash("sha256").update(plain).digest("hex").slice(0, 16);
}
