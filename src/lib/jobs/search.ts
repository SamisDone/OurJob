/** Matching a typed search against jobs: Today's filter box and the command palette use the same rule. */

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** The words of a search, folded: "Back-end  Lumen" is ["back-end", "lumen"]. */
export function queryWords(q: string): string[] {
  return fold(q).split(/\s+/).filter(Boolean);
}

/** Every word appears in the title or the company, in any order, ignoring case and accents. */
export function matchesJob(job: { title: string; company: string }, words: string[]): boolean {
  if (!words.length) return true;
  const text = fold(`${job.title} ${job.company}`);
  return words.every((w) => text.includes(w));
}

export type JobHit = { id: string; title: string; company: string; where: string; fit: number | null };

/** His feed jobs that match, in feed order (best fit first), at most `limit`. */
export function searchJobs(
  jobs: { id: string; title: string; company: string; where: string; fit: number | null }[],
  q: string,
  limit = 8,
): JobHit[] {
  const words = queryWords(q);
  if (!words.length) return [];
  return jobs
    .filter((j) => matchesJob(j, words))
    .slice(0, limit)
    .map(({ id, title, company, where, fit }) => ({ id, title, company, where, fit }));
}
