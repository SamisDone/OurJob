import type { Metadata } from "next";
import { headers } from "next/headers";
import { DemoWorkspace, type DemoMode } from "@/components/public/demo-workspace";
import { DEMO_EXAMPLES } from "@/lib/demo/examples";
import { demoAccess } from "@/lib/demo/service";

export const metadata: Metadata = {
  title: "Demo",
  description: "Tailor a made-up engineer's CV to any job post and see the estimated ATS score. No account needed.",
};

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ example?: string }> }) {
  const { example } = await searchParams;
  let mode: DemoMode;
  try {
    const access = await demoAccess(await headers());
    mode = !access.live
      ? { live: false, reason: access.reason }
      : access.ok
        ? { live: true, left: access.left }
        : { live: false, reason: "used", message: access.message };
  } catch {
    // The database is unreachable: the examples still work.
    mode = { live: false, reason: "off" };
  }
  return <DemoWorkspace examples={DEMO_EXAMPLES} mode={mode} initialExample={example} />;
}
