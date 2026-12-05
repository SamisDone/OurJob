import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LookSwitch } from "@/components/design/look-switch";
import { TrackerPreview } from "@/components/preview/previews";

export const metadata: Metadata = { title: "Tracker (preview)" };

/** Dev-only: The tracker with fictional data. ?state=loading, empty or error. ENABLE_DESIGN_TILE=1 shows it in a production build. */
export default async function Page({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_DESIGN_TILE !== "1") notFound();
  const { state } = await searchParams;
  return (
    <>
      <TrackerPreview state={state} />
      <LookSwitch floating />
    </>
  );
}
