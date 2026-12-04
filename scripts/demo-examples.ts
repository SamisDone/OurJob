/**
 * Writes the demo's saved examples (src/lib/demo/examples.json): three
 * fictional job posts tailored to the fictional Nadia Chowdhury profile on the
 * deployment's key. Visitors from the EEA, Switzerland and the UK see only
 * these, and everyone can open them without a live run.
 *
 *   pnpm exec tsx --env-file=.env.local scripts/demo-examples.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createGeminiProvider } from "../src/lib/llm/gemini";
import { tailorDemo } from "../src/lib/demo/tailor";

const POSTS = [
  { id: "lumen-backend", file: "01-lumen-backend.txt" },
  { id: "ledgerbird-payments", file: "03-ledgerbird-payments.txt" },
  { id: "tidewater-platform", file: "02-tidewater-platform.txt" },
];

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
const provider = createGeminiProvider({
  apiKey,
  model: process.env.LLM_MODEL || "gemini-3.5-flash-lite",
  fallbackModel: "gemini-3.8-flash",
  hedgeModel: "gemini-3.5-flash-lite",
});
const memory = new Map<string, unknown>();
const cache = { get: async (k: string) => memory.get(k), set: async (k: string, v: unknown) => void memory.set(k, v) };

async function main() {
  const out = [];
  for (const p of POSTS) {
    // The fixtures say they are fictional on a line of their own; the demo says so on the page instead.
    const post = readFileSync(`tests/fixtures/jds/${p.file}`, "utf8")
      .replace(/^FICTIONAL job post for tests\.\s*$/m, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    const started = Date.now();
    const result = await tailorDemo(post, { provider, cache });
    console.log(
      `${p.id}: ${result.job.title} at ${result.job.company}, score ${result.score} (master ${result.master}), ${Math.round((Date.now() - started) / 1000)} s`,
    );
    out.push({ id: p.id, post, result });
  }
  writeFileSync("src/lib/demo/examples.json", `${JSON.stringify(out, null, 1)}\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
