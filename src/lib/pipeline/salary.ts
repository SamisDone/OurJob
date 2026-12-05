import type { Salary } from "@/lib/jobs/types";

/**
 * Pay ranges from a post's text: "$87,069-$130,000", "$120k to $150k",
 * "USD 6,000 - 8,000 per month", "€70.000 - €90.000", "£60,000 to £75,000",
 * "CA$120k - CA$150k". Only ranges, only the currencies below written before
 * the number, and only numbers written in the text; anything else stays
 * unknown (golden rule 9). Dollars get their yearly figure here; other
 * currencies get it from the day's exchange rate in the daily run (fx.ts).
 */

/** Longest first, so "CA$" wins over "$". A letter code must not run on into a word ("EUROPE"). */
const CURRENCY_TOKENS: [string, string][] = [
  ["US$", "USD"],
  ["USD", "USD"],
  ["CA$", "CAD"],
  ["C$", "CAD"],
  ["CAD", "CAD"],
  ["AU$", "AUD"],
  ["A$", "AUD"],
  ["AUD", "AUD"],
  ["NZ$", "NZD"],
  ["NZD", "NZD"],
  ["HK$", "HKD"],
  ["HKD", "HKD"],
  ["S$", "SGD"],
  ["SGD", "SGD"],
  ["€", "EUR"],
  ["EUR", "EUR"],
  ["£", "GBP"],
  ["GBP", "GBP"],
  ["CHF", "CHF"],
  ["SEK", "SEK"],
  ["NOK", "NOK"],
  ["DKK", "DKK"],
  ["PLN", "PLN"],
  ["$", "USD"],
];
const CODE_OF = new Map(CURRENCY_TOKENS);
const CURRENCY = CURRENCY_TOKENS.map(([t]) => t.replace(/\$/g, "\\$") + (/[A-Z]$/.test(t) ? "(?![A-Za-z])" : "")).join(
  "|",
);

/** "87,069", "70.000" (thousands with a comma or a dot), "120", "1.5"; then an optional k. */
const AMOUNT = String.raw`(\d{1,3}(?:[.,]\d{3})+(?!\d)|\d+(?:\.\d{1,2})?)\s*([kK])?`;
const RANGE = new RegExp(
  String.raw`(?<![A-Za-z])(${CURRENCY})\s*${AMOUNT}\s*(?:-|–|to|and)\s*(?:${CURRENCY})?\s*${AMOUNT}(?:\s*[A-Z]{3}(?![A-Za-z]))?`,
  "g",
);
const PERIOD: [RegExp, Salary["period"]][] = [
  // "/month" right after the number has no word boundary before the slash, so it is matched on its own.
  [/^.{0,40}?(?:\b(?:per hour|an hour|hourly)|\/\s*h(?:ou)?r)\b/i, "hour"],
  [/^.{0,40}?(?:\b(?:per day|a day|daily)|\/\s*day)\b/i, "day"],
  [/^.{0,40}?(?:\b(?:per month|a month|monthly)|\/\s*mo(?:nth)?)\b/i, "month"],
];
export const PER_YEAR: Record<Salary["period"], number> = { year: 1, month: 12, day: 260, hour: 2080 };

const num = (digits: string, k?: string) =>
  (/^\d{1,3}(?:[.,]\d{3})+$/.test(digits) ? Number(digits.replace(/[.,]/g, "")) : Number(digits)) * (k ? 1000 : 1);

export function parseSalaryText(text: string): Salary | undefined {
  for (const m of text.matchAll(RANGE)) {
    const currency = CODE_OF.get(m[1].trim())!;
    const min = num(m[2], m[3]);
    const max = num(m[4], m[5] ?? m[3]);
    if (!min || !max || max < min) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 60);
    // "$5 and $10 billion", "$2-3M in funding": money, not pay.
    if (/^\s*(?:million|billion|mn|bn|m|b)\b/i.test(after)) continue;
    const period = PERIOD.find(([re]) => re.test(after))?.[1] ?? (max < 500 ? "hour" : "year");
    const annualMin = min * PER_YEAR[period];
    const annualMax = max * PER_YEAR[period];
    if (annualMin < 5_000 || annualMax > 2_000_000) continue;
    return {
      min,
      max,
      currency,
      period,
      ...(currency === "USD" ? { annualUsdMin: Math.round(annualMin), annualUsdMax: Math.round(annualMax) } : {}),
      source: "parsed_text",
    };
  }
  return undefined;
}
