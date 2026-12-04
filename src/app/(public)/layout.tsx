import type { ReactNode } from "react";
import { PublicShell } from "@/components/public/public-shell";
import { currentUser } from "@/lib/auth/session";

/** Pages anyone can open: the landing page, the demo and the privacy page (the proxy lets them through). */
export default async function PublicLayout({ children }: { children: ReactNode }) {
  const user = await currentUser().catch(() => null);
  return <PublicShell signedIn={!!user}>{children}</PublicShell>;
}
