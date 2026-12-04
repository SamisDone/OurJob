import { z } from "zod";
import { ApiError, limitPerHour, withUser } from "@/lib/api";
import { configuredModels } from "@/lib/llm";
import { KeysSecretMissing, normalizeKey } from "@/lib/keys/crypto";
import { getKeyStatus, removeUserKey, saveUserKey } from "@/lib/keys/store";
import { verifyGeminiKey } from "@/lib/keys/verify";
import { profileDb } from "@/lib/profile/service";

/**
 * GET: whether he has saved a key, and its last 4 characters. Never the key
 * itself. `required` is false only with LLM_PROVIDER=mock (tests).
 */
export const GET = withUser(async (_req, { user }) => ({
  ...(await getKeyStatus(profileDb(), user.id)),
  required: (process.env.LLM_PROVIDER || "gemini") !== "mock",
}));

/** PUT { key }: checks the key with Google (one models.get, no generate quota), then saves it encrypted. */
export const PUT = withUser(async (req, { user }) => {
  limitPerHour(user.id, "key-check", 20);
  const { key: raw } = z.object({ key: z.string().max(200) }).parse(await req.json());
  const key = normalizeKey(raw);
  if (!key) throw new ApiError(400, "That does not look like a Gemini API key. Copy the whole key from AI Studio.");
  const check = await verifyGeminiKey(key, configuredModels().standard);
  if (!check.ok) throw new ApiError(400, check.message);
  try {
    return await saveUserKey(profileDb(), user.id, key);
  } catch (e) {
    if (e instanceof KeysSecretMissing) {
      throw new ApiError(500, "Keys cannot be saved on this deployment yet. The owner needs to set KEYS_SECRET.");
    }
    throw e;
  }
});

/** DELETE: forgets his key. Tailoring and profile building stop until he adds one again. */
export const DELETE = withUser(async (_req, { user }) => removeUserKey(profileDb(), user.id));
