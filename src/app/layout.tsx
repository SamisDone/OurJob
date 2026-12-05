import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "OurJob", template: "%s | OurJob" },
  description: "Tailored CVs and fresh remote jobs, every morning.",
  // No logo mark exists (the brand is the text wordmark), so the tab gets an
  // empty icon instead of a /favicon.ico request that answers 404.
  icons: { icon: "data:," },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfbf8" },
    { media: "(prefers-color-scheme: dark)", color: "#110f0d" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <body className="min-h-dvh">
        <ThemeProvider>
          <TooltipProvider>
            {children}
            {/* Above the phone bottom bar. */}
            <Toaster position="bottom-right" duration={5000} mobileOffset={{ bottom: 80 }} />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
