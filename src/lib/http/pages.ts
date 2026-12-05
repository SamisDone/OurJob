import { robotsAllows } from "./robots";
import { safeFetch } from "./ssrf";

/** GET a page on a company's own site: the final URL after redirects and the body, or null on any failure. */
export type FetchPage = (url: string) => Promise<{ url: string; body: string } | null>;

/**
 * Pages on company sites. Their addresses come from a directory or a person,
 * so they go through safeFetch (SSRF guard, 2 MB cap, 10 s timeout, 3
 * redirects), one request per second per host. Only HTML and text are read.
 */
export function createPageFetcher(opts: { intervalMs?: number } = {}): FetchPage {
  const intervalMs = opts.intervalMs ?? 1000;
  const nextSlot = new Map<string, number>();
  const waitTurn = async (host: string) => {
    const t = Date.now();
    const slot = Math.max(t, nextSlot.get(host) ?? 0);
    nextSlot.set(host, slot + intervalMs);
    if (slot > t) await new Promise((r) => setTimeout(r, slot - t));
  };
  return async (url) => {
    try {
      await waitTurn(new URL(url).host);
      const res = await safeFetch(url);
      if (!/html|xml|text\/plain/i.test(res.contentType)) return null;
      return { url: res.url, body: res.body };
    } catch {
      return null;
    }
  };
}

/** A page fetcher that skips what the site's robots.txt disallows (null, like a failed fetch). */
export function withRobots(fetchPage: FetchPage): FetchPage {
  const robots = new Map<string, Promise<string>>();
  return async (url) => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return null;
    }
    if (!robots.has(u.origin))
      robots.set(
        u.origin,
        fetchPage(new URL("/robots.txt", u.origin).toString()).then((r) => r?.body ?? ""),
      );
    if (!robotsAllows(await robots.get(u.origin)!, u.pathname + u.search)) return null;
    return fetchPage(url);
  };
}
