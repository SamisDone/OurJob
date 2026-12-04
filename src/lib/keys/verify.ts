import { ApiError as GenAiError, GoogleGenAI } from "@google/genai";

export type KeyCheck = { ok: true } | { ok: false; reason: "invalid" | "forbidden" | "unavailable"; message: string };

type GetModel = (model: string) => Promise<unknown>;

/**
 * Checks a pasted key with one models.get request, which reads model details
 * and uses none of the key's generate quota. A bad key answers 400
 * API_KEY_INVALID (tests/fixtures/llm/gemini/models-get-invalid-key-400.json,
 * checked 2026-12-05).
 */
export async function verifyGeminiKey(apiKey: string, model: string, getModel?: GetModel): Promise<KeyCheck> {
  const get =
    getModel ??
    ((m: string) =>
      new GoogleGenAI({ apiKey, httpOptions: { timeout: 15_000, retryOptions: { attempts: 1 } } }).models.get({
        model: m,
      }));
  try {
    await get(model);
    return { ok: true };
  } catch (e) {
    const status = e instanceof GenAiError ? e.status : (e as { status?: number } | null)?.status;
    const text = e instanceof Error ? e.message : "";
    if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(text)) {
      return { ok: false, reason: "invalid", message: "Google says this key is not valid. Copy it again from AI Studio." };
    }
    if (status === 401 || status === 403) {
      return {
        ok: false,
        reason: "forbidden",
        message:
          "Google refused this key. Check that the Gemini API is enabled for its project, or create a new key in AI Studio.",
      };
    }
    return {
      ok: false,
      reason: "unavailable",
      message: "Google did not answer the key check. Try again in a minute.",
    };
  }
}
