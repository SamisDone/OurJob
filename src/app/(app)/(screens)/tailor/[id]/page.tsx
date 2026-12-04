import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NeedsProfile } from "@/components/shell/page-states";
import { TailorResultView, type TailorResult } from "@/components/tailor/tailor-view";
import { requireUser } from "@/lib/auth/session";
import { currentProfileStatus } from "@/lib/profile/status";
import { toTailorResult } from "@/lib/tailor/result";
import { getProfileVersion, getTailoring } from "@/lib/tailor/service";

export const metadata: Metadata = { title: "Tailored CV" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const status = await currentProfileStatus();
  if (status !== "confirmed") {
    return (
      <NeedsProfile
        title="Tailored CV"
        description="Your CV tailored to one job post, with its estimated ATS score."
        status={status}
      >
        A tailored CV only uses facts from your confirmed profile, so tailoring starts once you confirm it.
      </NeedsProfile>
    );
  }
  const user = await requireUser();
  const row = await getTailoring(user.id, (await params).id);
  if (!row?.tailored || !row.jobSpec || !row.atsTailored || !row.latex) notFound();
  const profile = await getProfileVersion(user.id, row.profileVersion);
  if (!profile) notFound();

  const spec = row.jobSpec;
  const result: TailorResult = toTailorResult(profile, {
    spec,
    jdClean: row.jdClean,
    tailored: row.tailored,
    latex: row.latex,
    ats: row.atsTailored,
    atsMaster: row.atsMaster,
  });
  const slug = [profile.basics.name, spec.company]
    .filter(Boolean)
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  return <TailorResultView result={result} newPostHref="/tailor" fileName={`${slug || "resume"}.tex`} />;
}
