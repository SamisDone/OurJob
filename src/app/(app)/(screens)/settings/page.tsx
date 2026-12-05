import type { Metadata } from "next";
import { Page, PageHeader, PageSection } from "@/components/shell/page-states";
import { SignOutButton } from "@/components/shell/sign-out";
import { ThemeControl } from "@/components/shell/theme-control";
import { DeleteAccount } from "@/components/settings/delete-account";
import { ExportData } from "@/components/settings/export-data";
import { GeminiKeyForm } from "@/components/settings/gemini-key-form";
import { isOwnerEmail } from "@/lib/auth/allowlist";
import { requireUser } from "@/lib/auth/session";
import { getKeyStatus } from "@/lib/keys/store";
import { profileDb } from "@/lib/profile/service";
import { AiSection } from "./ai-section";
import { RunsSection } from "./runs-section";
import { StorageSection } from "./storage-section";
import { PreferencesSection } from "./preferences-section";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const key = await getKeyStatus(profileDb(), user.id);
  return (
    <Page className="max-w-3xl">
      <PageHeader
        title="Settings"
        description="Your account, what the daily search looks for, and how the app works."
      />
      <div className="space-y-12">
        <PageSection id="account" title="Account" description={`Signed in as ${user.email}.`}>
          <SignOutButton />
        </PageSection>

        <PageSection
          id="gemini-key"
          title="Your Gemini key"
          description="OurJob uses your own free Gemini key to read your CV, tailor it and score jobs for you."
        >
          <GeminiKeyForm initial={key} />
        </PageSection>

        <PageSection
          id="preferences"
          title="Search preferences"
          description="What the daily job search looks for. Changes apply from the next run."
        >
          <PreferencesSection />
        </PageSection>

        <PageSection id="ai" title="AI provider" description="The model that reads job posts and tailors your CV.">
          <AiSection />
        </PageSection>

        <PageSection id="theme" title="Theme" description="System follows your device.">
          <ThemeControl />
        </PageSection>

        {isOwnerEmail(user.email) && (
          <PageSection
            id="storage"
            title="Storage"
            description="How full the database is. Only the owners of this deployment see this."
          >
            <StorageSection />
          </PageSection>
        )}

        {isOwnerEmail(user.email) && (
          <PageSection
            id="daily-search"
            title="Daily search"
            description="How the last runs went and what each source brought. Only the owners of this deployment see this."
          >
            <RunsSection userId={user.id} />
          </PageSection>
        )}

        <PageSection
          id="your-data"
          title="Your data"
          description="Download everything OurJob stores about you as one JSON file."
        >
          <ExportData />
        </PageSection>

        <PageSection
          id="delete-account"
          title="Delete account"
          description="Removes your account and everything OurJob stores about you."
        >
          <DeleteAccount />
        </PageSection>
      </div>
    </Page>
  );
}
