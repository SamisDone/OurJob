import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PoliteClient } from "@/lib/http/polite";
import { payOf } from "@/lib/jobs/feed";
import { fetchUsdRates, FX_URL, withAnnualUsd, type UsdRates } from "@/lib/pipeline/fx";
import { parseSalaryText } from "@/lib/pipeline/salary";

// One real response from api.frankfurter.dev (2026-12-05): units of each currency per 1 US dollar.
const fixture = JSON.parse(readFileSync("tests/fixtures/fx/frankfurter-latest-usd.json", "utf8"));
const http = (body: unknown) =>
  ({
    async getJson(url: string) {
      expect(url).toBe(FX_URL);
      return body;
    },
  }) as unknown as PoliteClient;

describe("salary text in other currencies", () => {
  it("reads euro, pound and other currency ranges, with dot or comma thousands", () => {
    expect(parseSalaryText("Salary: €70.000 - €90.000 per year")).toEqual({
      min: 70000,
      max: 90000,
      currency: "EUR",
      period: "year",
      source: "parsed_text",
    });
    expect(parseSalaryText("£60,000 to £75,000")).toMatchObject({ min: 60000, max: 75000, currency: "GBP" });
    expect(parseSalaryText("CA$120,000 - CA$150,000")).toMatchObject({ currency: "CAD", min: 120000 });
    expect(parseSalaryText("EUR 4.500 - 5.500 per month")).toMatchObject({ currency: "EUR", period: "month", min: 4500 });
    expect(parseSalaryText("CHF 110k-130k")).toMatchObject({ currency: "CHF", min: 110000, max: 130000 });
    expect(parseSalaryText("A$140k to A$160k")).toMatchObject({ currency: "AUD" });
  });

  it("keeps US dollars as before, with the yearly dollar figure", () => {
    expect(parseSalaryText("$120k to $150k")).toMatchObject({
      currency: "USD",
      annualUsdMin: 120000,
      annualUsdMax: 150000,
    });
    expect(parseSalaryText("$1.500 - $2.000 a month")).toMatchObject({ min: 1500, max: 2000, period: "month" });
  });

  it("leaves words, years and unsupported formats unknown", () => {
    expect(parseSalaryText("Hiring across EUROPE 2024-2025")).toBeUndefined();
    expect(parseSalaryText("₹12,00,000 - ₹18,00,000")).toBeUndefined();
    expect(parseSalaryText("Up to €90.000")).toBeUndefined();
  });
});

describe("exchange rates", () => {
  it("reads Frankfurter's US dollar rates", async () => {
    const rates = await fetchUsdRates(http(fixture));
    expect(rates.date).toBe("2026-12-04");
    expect(rates.perUsd.EUR).toBe(0.92584);
    expect(rates.perUsd.USD).toBe(1);
  });

  it("refuses an answer that is not a rates table", async () => {
    await expect(fetchUsdRates(http({ message: "not found" }))).rejects.toThrow();
  });
});

describe("yearly US dollar figures", () => {
  const rates: UsdRates = { date: "2026-12-04", perUsd: { USD: 1, EUR: 0.92584, GBP: 0.77227 } };

  it("converts another currency at the day's rate and per year", () => {
    expect(withAnnualUsd(parseSalaryText("€70.000 - €90.000"), rates)).toMatchObject({
      currency: "EUR",
      annualUsdMin: 75607,
      annualUsdMax: 97209,
    });
    expect(withAnnualUsd(parseSalaryText("£5,000 - £6,000 per month"), rates)).toMatchObject({
      annualUsdMin: Math.round((5000 * 12) / 0.77227),
    });
  });

  it("shows converted pay as approximate", () => {
    const pay = payOf(withAnnualUsd(parseSalaryText("€70.000 - €90.000"), rates) ?? null);
    expect(pay).toEqual({ min: 75607, max: 97209, approx: true });
  });

  it("leaves pay unknown without a rate, and leaves dollars alone", () => {
    const chf = parseSalaryText("CHF 110k-130k");
    expect(withAnnualUsd(chf, rates)).toEqual(chf);
    expect(withAnnualUsd(chf, null)).toEqual(chf);
    const usd = parseSalaryText("$120k to $150k");
    expect(withAnnualUsd(usd, rates)).toEqual(usd);
    expect(withAnnualUsd(undefined, rates)).toBeUndefined();
  });
});
