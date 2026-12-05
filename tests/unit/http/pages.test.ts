import { describe, expect, it } from "vitest";
import { createPageFetcher } from "@/lib/http/pages";
import type { safeFetch } from "@/lib/http/ssrf";
import { IngestError } from "@/lib/ingest/errors";

/** A safeFetch stand-in: an answer or an error per URL, and the URLs it was asked for. */
function fakeSafeFetch(answers: Record<string, string | IngestError>) {
  const asked: string[] = [];
  const fetch = (async (url: string) => {
    asked.push(url);
    const a = answers[url];
    if (a === undefined) throw new IngestError("not_found", "That page was not found (404).");
    if (a instanceof IngestError) throw a;
    return { url, status: 200, contentType: "text/html", body: a };
  }) as typeof safeFetch;
  return { fetch, asked };
}

const timeout = new IngestError("unreachable", "That site took longer than 10 seconds to answer.");

describe("createPageFetcher", () => {
  it("returns null for a page that fails", async () => {
    const { fetch } = fakeSafeFetch({ "https://acme.com/": timeout });
    const fetchPage = createPageFetcher({ intervalMs: 0, fetch });
    expect(await fetchPage("https://acme.com/")).toBeNull();
  });

  it("with skipUnreachableHosts, does not ask a host again after it timed out", async () => {
    const { fetch, asked } = fakeSafeFetch({ "https://acme.com/": timeout, "https://other.com/": "<p>ok</p>" });
    const fetchPage = createPageFetcher({ intervalMs: 0, fetch, skipUnreachableHosts: true });
    await fetchPage("https://acme.com/");
    expect(await fetchPage("https://acme.com/careers")).toBeNull();
    expect(await fetchPage("https://other.com/")).toEqual({ url: "https://other.com/", body: "<p>ok</p>" });
    expect(asked).toEqual(["https://acme.com/", "https://other.com/"]);
  });

  it("keeps asking a host whose page was missing or too large", async () => {
    const { fetch, asked } = fakeSafeFetch({
      "https://acme.com/big": new IngestError("fetch_failed", "That page is larger than 2 MB, so it was not read."),
      "https://acme.com/careers": "<p>Jobs</p>",
    });
    const fetchPage = createPageFetcher({ intervalMs: 0, fetch, skipUnreachableHosts: true });
    await fetchPage("https://acme.com/");
    await fetchPage("https://acme.com/big");
    expect(await fetchPage("https://acme.com/careers")).toEqual({
      url: "https://acme.com/careers",
      body: "<p>Jobs</p>",
    });
    expect(asked).toHaveLength(3);
  });

  it("without the option, asks a host again after a timeout", async () => {
    const { fetch, asked } = fakeSafeFetch({ "https://acme.com/": timeout });
    const fetchPage = createPageFetcher({ intervalMs: 0, fetch });
    await fetchPage("https://acme.com/");
    await fetchPage("https://acme.com/careers");
    expect(asked).toHaveLength(2);
  });
});
