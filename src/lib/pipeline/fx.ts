import { z } from "zod";
import type { PoliteClient } from "@/lib/http/polite";
import type { Salary } from "@/lib/jobs/types";
import { PER_YEAR } from "./salary";

/**
 * Daily reference rates (ECB) from Frankfurter: free, no key. Verified
 * 2026-12-05 against the real API (tests/fixtures/fx/frankfurter-latest-usd.json):
 * `rates` are units of each currency per 1 US dollar, dated the last ECB working day.
 * api.frankfurter.app now redirects here.
 */
export const FX_URL = "https://api.frankfurter.dev/v1/latest?base=USD";

const answer = z.object({
  base: z.literal("USD"),
  date: z.string(),
  rates: z.record(z.string(), z.number().positive()),
});

export type UsdRates = { date: string; perUsd: Record<string, number> };

/** One request per daily run; the run's HTTP client is polite (one request a second per host, backoff). */
export async function fetchUsdRates(http: PoliteClient): Promise<UsdRates> {
  const body = answer.parse(await http.getJson(FX_URL));
  return { date: body.date, perUsd: { ...body.rates, USD: 1 } };
}

/**
 * Adds the approximate yearly US dollar figures to pay in another currency.
 * Without rates, or for a currency the rates do not list, the pay keeps its
 * own figures and stays unknown in dollars (shown as not listed, never guessed).
 */
export function withAnnualUsd(salary: Salary | undefined, rates: UsdRates | null): Salary | undefined {
  if (!salary || salary.currency === "USD" || !rates) return salary;
  const perUsd = rates.perUsd[salary.currency];
  if (!perUsd) return salary;
  const yearly = (n: number) => Math.round((n * PER_YEAR[salary.period]) / perUsd);
  return {
    ...salary,
    ...(salary.min ? { annualUsdMin: yearly(salary.min) } : {}),
    ...(salary.max ? { annualUsdMax: yearly(salary.max) } : {}),
  };
}
