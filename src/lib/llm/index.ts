import "server-only";
import { eq } from "drizzle-orm";
import { ApiError } from "@/lib/api";
import { db, schema } from "@/lib/db/client";
import { keyId } from "@/lib/keys/crypto";
import { getUserKey } from "@/lib/keys/store";
import type { CacheStore } from "./cache";
import { createGeminiProvider, type GeminiOptions } from "./gemini";
import { createMockProvider } from "./mock";
import { LLMError, type LLMProvider } from "./types";

export { cachedGenerate } from "./cache";
export { LLMError } from "./types";
export type { LLMProvider } from "./types";

/**
 * Default model: lite passed every validator check on ten fictional posts in
 * about 13 s, and Flash's free tier allows only 20 requests a day
 * (DECISIONS.md, 2026-10-29). Both are free-tier eligible.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
/** Tried when the main model stays busy (503) or rate limited. */
export const DEFAULT_FALLBACK_MODEL = "gemini-3.8-flash";

/**
 * "standard" is LLM_MODEL, used for everything. "thorough" is the optional
 * LLM_THOROUGH_MODEL, which he can pick in Settings for writing the tailored
 * CV (the job post is still read by the standard model); when it is busy or its
 * daily limit is used up, it falls back to the standard model.
 */
export type ModelTier = "standard" | "thorough";

export function configuredModels(): { standard: string; thorough: string | null } {
  const standard = process.env.LLM_MODEL || DEFAULT_GEMINI_MODEL;
  const thorough = process.env.LLM_THOROUGH_MODEL?.trim() || null;
  return { standard, thorough: thorough && thorough !== standard ? thorough : null };
}

const providers = new Map<string, LLMProvider>();

function geminiOptions(tier: ModelTier): Omit<GeminiOptions, "apiKey"> {
  const { standard, thorough } = configuredModels();
  const useTier: ModelTier = tier === "thorough" && thorough ? "thorough" : "standard";
  return {
    model: useTier === "thorough" ? thorough! : standard,
    fallbackModel: useTier === "thorough" ? standard : process.env.LLM_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL,
    rpm: Number(process.env.LLM_RPM) || undefined,
    // When the main model is this slow (ms; default 10 s), a second request goes out: to lite again for the
    // standard tier (lite's daily quota is large), to lite for Thorough (Flash's free quota is 20 a day).
    slowMs: Number(process.env.LLM_SLOW_MS) || undefined,
    // The slow-answer backup is lite even when LLM_MODEL is Flash: a second Flash request doubles a 20-a-day quota.
    hedgeModel: process.env.LLM_HEDGE_MODEL || DEFAULT_GEMINI_MODEL,
    callTimeoutMs: Number(process.env.LLM_CALL_TIMEOUT_MS) || undefined,
  };
}

function remember(key: string, make: () => LLMProvider): LLMProvider {
  const existing = providers.get(key);
  if (existing) return existing;
  const provider = make();
  // Each provider keeps its own per-minute counter; drop the oldest when many people use the app.
  if (providers.size >= 200) providers.delete(providers.keys().next().value!);
  providers.set(key, provider);
  return provider;
}

/**
 * The deployment's own key (GEMINI_API_KEY). It serves only the public demo,
 * which sends the fictional profile and a pasted job post, never a person's
 * data (Gemini's free tier must not receive personal information).
 * LLM_PROVIDER=gemini (default) or mock.
 */
export function getLLMProvider(tier: ModelTier = "standard"): LLMProvider {
  const kind = process.env.LLM_PROVIDER || "gemini";
  if (kind === "mock") return remember(`mock:${tier}`, createMockProvider);
  if (kind !== "gemini") throw new LLMError("auth", `Unknown LLM_PROVIDER "${kind}". Use gemini or mock.`);
  return remember(`server:${tier}`, () => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new LLMError("auth", "No Gemini API key is set. Add GEMINI_API_KEY to the deployment's environment.");
    }
    return createGeminiProvider({ apiKey, ...geminiOptions(tier) });
  });
}

export const NO_KEY_MESSAGE = "Add your Gemini API key in Settings first. It takes about 2 minutes and is free.";

/**
 * A provider on his own Gemini key, for everything about him: reading his CV,
 * the job posts he pastes, tailoring and suggestions. Without a key the call
 * is refused with copy that points to Settings. LLM_PROVIDER=mock skips keys.
 */
export async function getUserLLMProvider(userId: string, tier: ModelTier = "standard"): Promise<LLMProvider> {
  if ((process.env.LLM_PROVIDER || "gemini") === "mock") return getLLMProvider(tier);
  const apiKey = await getUserKey(db, userId);
  if (!apiKey) throw new ApiError(409, NO_KEY_MESSAGE);
  return remember(`user:${keyId(apiKey)}:${tier}`, () =>
    createGeminiProvider({
      apiKey,
      ...geminiOptions(tier),
      authMessage: "Google did not accept your Gemini key. Add a new one in Settings.",
    }),
  );
}

/** llm_cache as the cache store, with rows tied to him so deleting his account deletes them. */
export function userCacheStore(userId: string): CacheStore {
  return {
    get: dbCacheStore.get,
    async set(key, output) {
      await db
        .insert(schema.llmCache)
        .values({ key, output, userId })
        .onConflictDoUpdate({ target: schema.llmCache.key, set: { output, userId } });
    },
  };
}

/** llm_cache table as the cache store. */
export const dbCacheStore: CacheStore = {
  async get(key) {
    const [row] = await db
      .select({ output: schema.llmCache.output })
      .from(schema.llmCache)
      .where(eq(schema.llmCache.key, key));
    return row?.output;
  },
  async set(key, output) {
    await db
      .insert(schema.llmCache)
      .values({ key, output })
      .onConflictDoUpdate({ target: schema.llmCache.key, set: { output } });
  },
};
