import { createPageFetcher, withRobots } from "@/lib/http/pages";
import { PoliteHttpError, type PoliteClient } from "@/lib/http/polite";
import { ADAPTERS } from "@/lib/sources/boards";
import { checkCareersPage } from "@/lib/sources/careers-jsonld";
import type { SiteDeps } from "./site-detect";

/**
 * The network side of site detection. Company sites come from a directory or
 * a person, so they go through the page fetcher (SSRF guard, one request per
 * second per host). Board probes go through the polite client like every
 * board fetch; a careers page "board" is checked on the company's site.
 */
export function createSiteDeps(http: PoliteClient, opts: { intervalMs?: number } = {}): SiteDeps {
  const fetchPage = createPageFetcher({ ...opts, skipUnreachableHosts: true });
  const robotsPages = withRobots(fetchPage);
  return {
    fetchPage,
    async probeBoard({ ats, slug }) {
      if (ats === "careers-jsonld") {
        const page = await robotsPages(slug);
        return page ? ((await checkCareersPage(robotsPages, page, "", new Date()))?.postings ?? null) : null;
      }
      const adapter = ADAPTERS[ats];
      try {
        return adapter.parse(await http.getJson(adapter.url(slug)));
      } catch (e) {
        if (e instanceof PoliteHttpError || e instanceof SyntaxError) return null;
        throw e;
      }
    },
    checkCareersPage: (page, name) => checkCareersPage(robotsPages, page, name, new Date()),
  };
}
