import type { TailorResult } from "@/components/tailor/tailor-view";
import examples from "./examples.json";

/**
 * Saved demo results: three fictional job posts tailored to the fictional
 * Nadia Chowdhury profile by the real pipeline (scripts/demo-examples.ts).
 */
export type DemoExample = { id: string; post: string; result: TailorResult };

export const DEMO_EXAMPLES = examples as DemoExample[];

export function demoExample(id: string | undefined): DemoExample | undefined {
  return DEMO_EXAMPLES.find((e) => e.id === id);
}
