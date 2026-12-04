import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { REPO_URL } from "@/lib/http/user-agent";

/** "OurJob" set as text: the public pages have no logo tile. */
export function Wordmark() {
  return <span className="text-base font-semibold tracking-tight">OurJob</span>;
}

/**
 * The frame for pages anyone can open without signing in: the landing page,
 * the demo and the privacy page. A plain top bar, the page, a short footer.
 */
export function PublicShell({ children, signedIn }: { children: ReactNode; signedIn: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center justify-between gap-4 px-6 md:px-8 lg:px-10">
          <Link href="/" className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Wordmark />
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1">
            <Button asChild variant="ghost" className="hidden sm:inline-flex">
              <Link href="/demo">Demo</Link>
            </Button>
            <Button asChild variant="ghost" className="hidden sm:inline-flex">
              <Link href="/privacy">Privacy</Link>
            </Button>
            <Button asChild variant="outline" className="ml-1">
              <Link href={signedIn ? "/today" : "/sign-in"}>{signedIn ? "Open the app" : "Sign in"}</Link>
            </Button>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-6 text-sm text-muted-foreground md:px-8 lg:px-10">
          <p>Free and open source under the MIT license.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/demo" className="hover:text-foreground sm:hidden">
              Demo
            </Link>
            <Link href="/privacy" className="hover:text-foreground">
              Privacy
            </Link>
            <a href={REPO_URL} className="hover:text-foreground" target="_blank" rel="noreferrer">
              Code on GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
