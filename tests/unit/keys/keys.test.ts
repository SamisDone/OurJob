import { readFileSync } from "node:fs";
import { ApiError } from "@google/genai";
import { describe, expect, it } from "vitest";
import { decryptKey, encryptKey, keyHint, normalizeKey } from "@/lib/keys/crypto";
import { verifyGeminiKey } from "@/lib/keys/verify";

const SECRET = "test-secret-that-is-long-enough-1234";
const KEY = "AIzaSyFictionalKeyForTests0000000000000";

describe("key encryption", () => {
  it("round-trips and never stores the key in the clear", () => {
    const stored = encryptKey(KEY, SECRET);
    expect(stored.startsWith("v1.")).toBe(true);
    expect(stored).not.toContain(KEY);
    expect(decryptKey(stored, SECRET)).toBe(KEY);
  });

  it("uses a new IV each time", () => {
    expect(encryptKey(KEY, SECRET)).not.toBe(encryptKey(KEY, SECRET));
  });

  it("refuses a changed value or another secret", () => {
    const stored = encryptKey(KEY, SECRET);
    const parts = stored.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptKey(parts.join("."), SECRET)).toThrow();
    expect(() => decryptKey(stored, `${SECRET}-other`)).toThrow();
  });

  it("refuses to work without a real secret", () => {
    expect(() => encryptKey(KEY, "short")).toThrow(/KEYS_SECRET/);
  });

  it("shows only the last 4 characters", () => {
    expect(keyHint(KEY)).toBe("0000");
  });

  it("accepts a pasted key with spaces or quotes and refuses other text", () => {
    expect(normalizeKey(`  "${KEY}"\n`)).toBe(KEY);
    // The newer format starts with "AQ." and has dots (fictional value).
    const newer = "AQ.Ab8RN6FictionalKeyForTests.0000000000000000000000";
    expect(normalizeKey(newer)).toBe(newer);
    expect(normalizeKey("my key")).toBeNull();
    expect(normalizeKey("https://aistudio.google.com/apikey")).toBeNull();
  });
});

describe("verifyGeminiKey", () => {
  const invalid = readFileSync("tests/fixtures/llm/gemini/models-get-invalid-key-400.json", "utf8");

  it("accepts a key Google answers for", async () => {
    const r = await verifyGeminiKey(KEY, "gemini-3.5-flash-lite", async () =>
      JSON.parse(readFileSync("tests/fixtures/llm/gemini/models-get-200.json", "utf8")),
    );
    expect(r).toEqual({ ok: true });
  });

  it("names a key Google calls invalid (real 400 body)", async () => {
    const r = await verifyGeminiKey(KEY, "m", async () => {
      throw new ApiError({ message: invalid, status: 400 });
    });
    expect(r).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("tells a refused key from Google not answering", async () => {
    const forbidden = await verifyGeminiKey(KEY, "m", async () => {
      throw new ApiError({ message: "PERMISSION_DENIED", status: 403 });
    });
    expect(forbidden).toMatchObject({ ok: false, reason: "forbidden" });
    const down = await verifyGeminiKey(KEY, "m", async () => {
      throw new Error("fetch failed");
    });
    expect(down).toMatchObject({ ok: false, reason: "unavailable" });
  });
});
