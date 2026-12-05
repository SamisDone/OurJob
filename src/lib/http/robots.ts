/**
 * robots.txt, read the way RFC 9309 describes: the group for our product
 * token ("OurJob") if there is one, else the "*" group; the longest matching
 * Allow or Disallow rule wins, Allow on a tie; "*" and "$" in paths. A file
 * we cannot read allows everything, as the RFC says for 4xx answers.
 */

type Rule = { allow: boolean; pattern: string };

const AGENT = "ourjob";

function parseGroups(txt: string): Map<string, Rule[]> {
  const groups = new Map<string, Rule[]>();
  let agents: string[] = [];
  let inRules = false;
  for (const line of txt.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/.exec(line.replace(/#.*/, ""));
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2];
    if (key === "user-agent") {
      if (inRules) agents = [];
      inRules = false;
      const agent = value.toLowerCase();
      agents.push(agent);
      if (!groups.has(agent)) groups.set(agent, []);
    } else if (key === "allow" || key === "disallow") {
      inRules = true;
      if (!value) continue; // "Disallow:" with nothing allows everything.
      for (const a of agents) groups.get(a)!.push({ allow: key === "allow", pattern: value });
    }
  }
  return groups;
}

function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${re}${anchored ? "$" : ""}`).test(path);
}

/** Whether robots.txt lets us fetch the path ("/careers?x=1"). */
export function robotsAllows(robotsTxt: string, path: string): boolean {
  const groups = parseGroups(robotsTxt);
  const rules = groups.get(AGENT) ?? groups.get("*") ?? [];
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    )
      best = rule;
  }
  return best ? best.allow : true;
}
