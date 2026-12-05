import "server-only";
import { ApiError, type ApiUser } from "@/lib/api";
import { isOwnerEmail } from "@/lib/auth/allowlist";
import { createPoliteClient } from "@/lib/http/polite";
import { CompanyError } from "./manage";
import { createSiteDeps } from "./site-fetch";

/** Only the owners change the shared list of companies. */
export function requireOwner(user: ApiUser) {
  if (!isOwnerEmail(user.email)) throw new ApiError(403, "Only the owner of this deployment can change the companies.");
}

/** Company errors as API errors, with copy that can be shown as is. */
export async function companyCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof CompanyError) throw new ApiError(e.status, e.message);
    throw e;
  }
}

/** Board checks from a person's request, polite like the daily run. */
export const siteDeps = () => createSiteDeps(createPoliteClient({ retries: 1, timeoutMs: 10_000 }));
