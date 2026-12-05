import type { Metadata } from "next";
import { CompaniesEmpty, CompaniesLoadError, CompaniesView } from "@/components/companies/companies-view";
import { isOwnerEmail } from "@/lib/auth/allowlist";
import { requireUser } from "@/lib/auth/session";
import { listCompanies, type CompanyRow } from "@/lib/companies/manage";
import { getPreferencesOrDraft, profileDb } from "@/lib/profile/service";

export const metadata: Metadata = { title: "Companies" };

export default async function Page() {
  const user = await requireUser();
  const isOwner = isOwnerEmail(user.email);
  let companies: CompanyRow[];
  try {
    const { data: prefs } = await getPreferencesOrDraft(user.id);
    companies = await listCompanies(profileDb(), prefs.excludedCompanies);
  } catch (e) {
    console.error("[companies] the list did not load:", e instanceof Error ? e.message : "unknown");
    return <CompaniesLoadError />;
  }
  if (!companies.length) return <CompaniesEmpty isOwner={isOwner} />;
  return <CompaniesView companies={companies} isOwner={isOwner} now={new Date()} />;
}
