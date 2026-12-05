import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ScoreCard } from "@/components/tailor/score-card";
import { Button } from "@/components/ui/button";
import { openSignIn } from "@/lib/auth/allowlist";
import { currentUser } from "@/lib/auth/session";
import { DEMO_EXAMPLES } from "@/lib/demo/examples";
import { REPO_URL } from "@/lib/http/user-agent";

export const metadata: Metadata = {
  title: { absolute: "OurJob: tailored CVs and fresh remote jobs" },
  description:
    "Free and open source. Tailor your CV to a job post without inventing anything, see an honest match score, and get remote jobs from companies' own boards every day.",
};

const SECTIONS = [
  {
    title: "Your CV, rewritten for one job",
    body: "Paste a job post, messy select-all text included. OurJob picks and reorders your real experience to match it and gives you LaTeX that opens in Overleaf in one click. Every line traces back to your own CV: it never adds a skill, title, date or number you do not have.",
  },
  {
    title: "A match score that shows its work",
    body: "Each tailored CV gets an estimated ATS score, with the words the post asks for that your CV has and the ones it is missing. It is labeled as an estimate, because it is one.",
  },
  {
    title: "Jobs from the companies themselves",
    body: "Every day OurJob checks about 130 companies' own job boards and a few remote job boards. It keeps posts from the last 7 days that are open to where you live, ranks them by fit and pay, and shows where each one came from. Unknown pay says not listed.",
  },
  {
    title: "Free, with your own Gemini key",
    body: "OurJob uses Google's Gemini through a free key you create yourself in about 2 minutes, so what you send goes to Google under your own account. A board tracks what you saved, applied to and heard back from.",
  },
] as const;

export default async function Landing({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  if (await currentUser().catch(() => null)) redirect("/today");
  const { deleted } = await searchParams;
  const example = DEMO_EXAMPLES[0];
  const open = openSignIn();

  return (
    <div className="mx-auto w-full max-w-5xl px-6 pt-12 pb-20 md:px-8 md:pt-20 lg:px-10">
      {deleted && (
        <p role="status" className="mb-8 text-sm text-muted-foreground">
          Your account and its data were deleted.
        </p>
      )}

      <section aria-labelledby="hero" className="max-w-2xl">
        <h1 id="hero" className="text-4xl font-semibold tracking-tight text-balance md:text-5xl">
          Tailored CVs and fresh remote jobs, every morning.
        </h1>
        <p className="mt-5 text-lg text-pretty text-muted-foreground">
          OurJob is a free, open-source job search helper for software engineers. It reads your CV once, rewrites it for
          each job you paste without inventing anything, and finds remote jobs you can actually apply to.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/demo">Try the demo</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/sign-in">{open ? "Sign in with Google" : "Sign in"}</Link>
          </Button>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">The demo needs no account and uses a made-up CV.</p>
      </section>

      <div className="mt-20 grid gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-12">
          {SECTIONS.map((s, i) => (
            <section key={s.title} aria-labelledby={`s${i}`} className="max-w-prose">
              <h2 id={`s${i}`} className="text-lg font-semibold tracking-tight">
                {s.title}
              </h2>
              <p className="mt-2 text-muted-foreground">{s.body}</p>
            </section>
          ))}
          <p className="max-w-prose text-muted-foreground">
            Want to run it yourself?{" "}
            <a href={REPO_URL} className="font-medium text-foreground underline underline-offset-4">
              The code is on GitHub
            </a>{" "}
            and deploys on free tiers.
          </p>
        </div>

        {example && (
          <figure className="space-y-3 lg:sticky lg:top-8 lg:self-start">
            {/* A sample of the app beside the text, so it keeps a frame. */}
            <div className="rounded-xl border p-6">
              <ScoreCard
                score={example.result.score}
                master={example.result.master}
                parts={example.result.parts}
                matched={example.result.matched}
                missing={example.result.missing}
              />
            </div>
            <figcaption className="text-sm text-muted-foreground">
              A real result for a fictional engineer and the {example.result.job.title} post at{" "}
              {example.result.job.company}.{" "}
              <Link
                href={`/demo?example=${example.id}`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                Open the full example
              </Link>
            </figcaption>
          </figure>
        )}
      </div>
    </div>
  );
}
