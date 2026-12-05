import type { TailorResult } from "@/components/tailor/tailor-view";
import { buildCvDocument } from "@/lib/cv/build";
import type { AtsReport } from "@/lib/jobs/types";
import type { JobSpec, MasterProfile, TailoredResume } from "@/lib/profile/schema";
import { cvChanges, jobMarks } from "./report";

/** What the tailored-CV screen shows, from a tailoring (saved, or the demo's). */
export function toTailorResult(
  profile: MasterProfile,
  t: { spec: JobSpec; jdClean: string; tailored: TailoredResume; latex: string; ats: AtsReport; atsMaster?: AtsReport | null },
): TailorResult {
  const matchedTerms = new Set(t.ats.matched.map((m) => m.term));
  const keywords = t.spec.keywords.filter((k) => k.kind !== "title");
  const changes = cvChanges(profile, t.tailored);
  const roleCompanies = new Set(profile.experience.map((e) => e.company));
  return {
    job: { title: t.spec.title, company: t.spec.company ?? "", text: t.jdClean },
    marks: jobMarks(
      t.jdClean,
      keywords.filter((k) => matchedTerms.has(k.term)),
      keywords.filter((k) => !matchedTerms.has(k.term)),
    ),
    cv: buildCvDocument(profile, t.tailored),
    latex: t.latex,
    changes,
    score: t.ats.score,
    master: t.atsMaster?.score ?? t.ats.score,
    parts: t.ats.components,
    matched: t.ats.matched.map((m) => m.term),
    missing: t.ats.missing.map((m) => m.term),
    // Role bullets left out, with why (projects not chosen are only in Changes).
    removed: changes
      .filter((c) => c.kind === "dropped" && roleCompanies.has(c.where))
      .map((c) => (c.kind === "dropped" ? { where: c.where, text: c.text, reason: c.reason } : null))
      .filter((x): x is { where: string; text: string; reason: string } => x !== null),
  };
}

/** The bullets of a tailored CV by role and project, with the refs an edit names. */
export function editableBullets(profile: MasterProfile, t: TailoredResume) {
  const role = (id: string) => profile.experience.find((e) => e.id === id);
  const project = (id: string) => profile.projects.find((p) => p.id === id);
  return [
    ...t.experience.map((e) => {
      const r = role(e.experienceId);
      return {
        where: r ? `${r.title}, ${r.company}` : "Role",
        items: e.bullets.map((b, i) => ({ ref: `experience:${e.experienceId}:${i}`, text: b.text })),
      };
    }),
    ...t.projects.map((p) => ({
      where: project(p.projectId)?.name ?? "Project",
      items: p.bullets.map((b, i) => ({ ref: `projects:${p.projectId}:${i}`, text: b.text })),
    })),
  ].filter((g) => g.items.length);
}

/** His roles and projects, for "Where have you used it?". */
export function profilePlaces(profile: MasterProfile) {
  return [
    ...profile.experience.map((e) => ({ id: e.id, label: `${e.title}, ${e.company}`, kind: "role" as const })),
    ...profile.projects.map((p) => ({ id: p.id, label: p.name, kind: "project" as const })),
  ];
}
