import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { p1OutputSchema } from "@/lib/llm/prompts/p1-profile";
import { normalizeProfile } from "@/lib/profile/normalize";
import type { TailoredResume } from "@/lib/profile/schema";
import { editBullet } from "@/lib/tailor/edit";
import type { GapKeyword, MatchedKeyword } from "@/lib/tailor/keywords";

const profile = normalizeProfile(
  p1OutputSchema.parse(JSON.parse(readFileSync("tests/fixtures/llm/p1-profile/nadia-chowdhury.json", "utf8")).output),
);
const matched: MatchedKeyword[] = [
  { term: "Kafka", canonical: "Kafka", importance: "must", proofIds: ["b_1_2", "sk_kafka"] },
  { term: "Go", canonical: "Go", importance: "must", proofIds: ["b_1_1", "sk_go"] },
];
const gaps: GapKeyword[] = [
  { term: "OpenTelemetry", canonical: "OpenTelemetry", synonyms: ["OTel"], importance: "nice" },
];
const ctx = { profile, matched, gaps, pages: 1 as const };

const resume = (): TailoredResume => ({
  headline: "Backend Engineer",
  sections: ["summary", "skills", "experience", "projects", "education"],
  skills: [{ group: "Languages", items: [{ name: "Go", skillId: "sk_go" }] }],
  experience: [
    {
      experienceId: "exp_1",
      bullets: [
        {
          text: "Designed the rate-quote service in Go that answers about 1,200 requests per second at p99 under 80 ms.",
          boldPhrases: ["rate-quote service", "80 ms"],
          sourceIds: ["b_1_1"],
          keywordsUsed: ["Go"],
        },
        {
          text: "Moved nightly billing jobs from cron scripts to a Kafka-based event pipeline; cut failed invoice runs by roughly 60%.",
          boldPhrases: ["Kafka"],
          sourceIds: ["b_1_2"],
          keywordsUsed: ["Kafka"],
        },
      ],
      tech: ["Go", "PostgreSQL", "Kafka", "Redis", "Docker", "Kubernetes", "gRPC"],
    },
  ],
  projects: [],
  educationIds: [],
  certificationIds: [],
  awardIds: [],
  notes: [],
});

const REF = "experience:exp_1:0";
const reasons = (r: ReturnType<typeof editBullet>) => (r.ok ? [] : r.reasons);

describe("editBullet", () => {
  it("accepts a rewording and changes only that bullet", () => {
    const before = resume();
    const r = editBullet(before, REF, "Designed the rate-quote service in Go, about 1,200 requests per second.", ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.resume.experience[0].bullets[0].text).toBe(
      "Designed the rate-quote service in Go, about 1,200 requests per second.",
    );
    // A bold phrase no longer in the text is dropped; the other bullet is untouched.
    expect(r.resume.experience[0].bullets[0].boldPhrases).toEqual(["rate-quote service"]);
    expect(r.resume.experience[0].bullets[1]).toEqual(before.experience[0].bullets[1]);
    expect(before.experience[0].bullets[0].text).toContain("80 ms");
  });

  it("allows shortening that drops a detail", () => {
    expect(editBullet(resume(), REF, "Designed the rate-quote service in Go.", ctx).ok).toBe(true);
  });

  it("refuses a number the source does not have", () => {
    const r = editBullet(resume(), REF, "Designed the rate-quote service in Go that answers 5,000 requests per second.", ctx);
    expect(r.ok).toBe(false);
    expect(reasons(r)).toHaveLength(1);
    expect(reasons(r)[0]).toMatch(/5,000/);
  });

  it("refuses a keyword he does not have", () => {
    const r = editBullet(resume(), REF, "Designed the rate-quote service in Go with OpenTelemetry tracing.", ctx);
    expect(reasons(r).join(" ")).toMatch(/OpenTelemetry/);
  });

  it("refuses a tool the bullet's source does not name, even one in his profile", () => {
    const r = editBullet(resume(), REF, "Designed the rate-quote service in Go and Redis for about 1,200 requests per second.", ctx);
    expect(reasons(r).join(" ")).toMatch(/Redis/);
  });

  it("tidies an em dash and collapses spaces", () => {
    const dash = String.fromCharCode(0x2014);
    const r = editBullet(resume(), REF, `Designed the rate-quote service in Go ${dash}  about 1,200 requests per second.`, ctx);
    expect(r.ok && r.resume.experience[0].bullets[0].text).not.toContain(dash);
  });

  it("refuses an unknown bullet or empty text", () => {
    expect(reasons(editBullet(resume(), "experience:exp_1:9", "Anything at all.", ctx))[0]).toMatch(/no longer/);
    expect(reasons(editBullet(resume(), "summary", "Anything at all.", ctx))[0]).toMatch(/no longer/);
    expect(reasons(editBullet(resume(), REF, "   ", ctx))[0]).toMatch(/Write the bullet/);
  });
});
