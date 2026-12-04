import type { TailorResult } from "@/components/tailor/tailor-view";
import { buildCvDocument } from "@/lib/cv/build";
import { renderLatex } from "@/lib/latex/render";
import type { CacheStore } from "@/lib/llm/cache";
import type { LLMProvider } from "@/lib/llm/types";
import { masterProfileSchema, type MasterProfile } from "@/lib/profile/schema";
import { tailorCv, type TailorStage } from "@/lib/tailor/pipeline";
import { atsReports } from "@/lib/tailor/report";
import { toTailorResult } from "@/lib/tailor/result";
import nadia from "./nadia-profile.json";

/** Nadia Chowdhury, the fictional backend engineer the demo tailors. Never a real person's data. */
export const DEMO_PROFILE: MasterProfile = masterProfileSchema.parse(nadia);

/** The same pipeline as a signed-in tailoring, on Nadia's profile, with nothing saved. */
export async function tailorDemo(
  jd: string,
  deps: { provider: LLMProvider; cache: CacheStore; onStage?: (s: TailorStage) => void; signal?: AbortSignal },
): Promise<TailorResult> {
  const res = await tailorCv(jd, DEMO_PROFILE, deps);
  deps.signal?.throwIfAborted();
  const latex = renderLatex(buildCvDocument(DEMO_PROFILE, res.resume));
  const ats = atsReports(res.spec, DEMO_PROFILE, res.resume);
  return toTailorResult(DEMO_PROFILE, {
    spec: res.spec,
    jdClean: res.cleaned,
    tailored: res.resume,
    latex,
    ats: ats.tailored,
    atsMaster: ats.master,
  });
}
