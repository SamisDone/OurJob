import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { REPO_URL } from "@/lib/http/user-agent";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What OurJob stores, what it sends to Google, and how to delete it.",
};

const GEMINI_TERMS = "https://ai.google.dev/gemini-api/terms";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-lg font-semibold tracking-tight">
        {title}
      </h2>
      <div className="space-y-3 text-muted-foreground [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_strong]:font-medium [&_strong]:text-foreground">
        {children}
      </div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 pt-12 pb-20 md:px-8 md:pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">Privacy</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        What OurJob stores, what it sends to Google, and how to delete it. Updated 5 December 2026.
      </p>

      <div className="mt-12 space-y-12">
        <Section id="stores" title="What OurJob stores">
          <p>When you sign in with Google, OurJob stores:</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>your Google email address, name and profile picture;</li>
            <li>the CV files and text you add, and text it reads from your GitHub and portfolio when you ask it to;</li>
            <li>your profile, its earlier versions and your search preferences;</li>
            <li>your job matches, tracker notes and tailored CVs;</li>
            <li>your Gemini API key, encrypted, with its last 4 characters in the clear so you can tell which one it is;</li>
            <li>the model&apos;s answers about you, so the same request is not sent twice.</li>
          </ul>
          <p>
            It is kept in this deployment&apos;s Postgres database. In the app only you can see it. The person who runs
            this deployment can reach the database. There are no ads, no analytics and no tracking.
          </p>
        </Section>

        <Section id="google" title="What goes to Google">
          <p>
            OurJob uses Google&apos;s Gemini API with <strong>your own key</strong>. To build your profile, tailor a CV
            and score jobs, it sends your CV text, your profile and the job posts you paste to Google under your key and
            your agreement with Google, not this deployment&apos;s.
          </p>
          <p>
            On Google&apos;s free tier, Google may use what you send to improve its products, and people at Google may
            read it. If you would rather that did not happen, turn on billing for your key in Google AI Studio; the paid
            tier is not used that way. If you are in the EU, the EEA, Switzerland or the UK, Google&apos;s terms ask for
            the paid tier. The Gemini API is for people 18 and older. Read{" "}
            <a href={GEMINI_TERMS} target="_blank" rel="noreferrer">
              Google&apos;s Gemini API terms
            </a>
            .
          </p>
        </Section>

        <Section id="demo" title="The demo">
          <p>
            The <Link href="/demo">demo</Link> needs no account. It sends Google only the job post you paste and the
            profile of Nadia Chowdhury, who is made up, using this deployment&apos;s key. To limit live runs it stores a
            code made from your IP address that changes every day and cannot be turned back into the address; it is
            deleted after 2 days. The demo sets no cookies.
          </p>
        </Section>

        <Section id="jobs" title="Job sources">
          <p>
            Jobs come from companies&apos; own job boards and from remote job boards&apos; public APIs. OurJob does not
            send them anything about you. Opening a posting takes you to their site, where their own privacy terms
            apply.
          </p>
        </Section>

        <Section id="browser" title="In your browser">
          <p>
            After you sign in, a cookie keeps you signed in for up to 30 days. Your browser also remembers your theme,
            whether the sidebar is open, and a few view settings. The site&apos;s host keeps short request logs, which
            include IP addresses.
          </p>
        </Section>

        <Section id="delete" title="Deleting your data">
          <p>
            In <strong>Settings</strong>, <strong>Delete my account</strong> deletes everything listed above at once.
            You can also remove just your Gemini key there, and delete the key itself in Google AI Studio.
          </p>
        </Section>

        <Section id="code" title="Open source">
          <p>
            OurJob is open source under the MIT license.{" "}
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              Read the code on GitHub
            </a>
            , or host your own copy.
          </p>
        </Section>
      </div>
    </div>
  );
}
