import { PoliteHttpError, type PoliteClient } from "@/lib/http/polite";
import { safeFetch } from "@/lib/http/ssrf";
import { ADAPTERS } from "@/lib/sources/boards";
import type { SiteDeps } from "./site-detect";

/**
 * The network side of site detection. Company sites come from a directory or
 * a person, so they go through safeFetch (SSRF guard, 2 MB cap, 10 s timeout,
 * 3 redirects), one request per second per host. Board probes go through the
 * polite client like every board fetch.
 */
export function createSiteDeps(http: PoliteClient, opts: { intervalMs?: number } = {}): SiteDeps {
  const intervalMs = opts.intervalMs ?? 1000;
  const nextSlot = new Map<string, number>();
  const waitTurn = async (host: string) => {
    const t = Date.now();
    const slot = Math.max(t, nextSlot.get(host) ?? 0);
    nextSlot.set(host, slot + intervalMs);
    if (slot > t) await new Promise((r) => setTimeout(r, slot - t));
  };
  return {
    async fetchPage(url) {
      try {
        await waitTurn(new URL(url).host);
        const res = await safeFetch(url);
        if (!/html|xml|text\/plain/i.test(res.contentType)) return null;
        return { url: res.url, body: res.body };
      } catch {
        return null;
      }
    },
    async probeBoard({ ats, slug }) {
      const adapter = ADAPTERS[ats];
      try {
        return adapter.parse(await http.getJson(adapter.url(slug)));
      } catch (e) {
        if (e instanceof PoliteHttpError || e instanceof SyntaxError) return null;
        throw e;
      }
    },
  };
}
