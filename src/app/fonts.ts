import { Geist_Mono, Newsreader, Schibsted_Grotesk } from "next/font/google";
import localFont from "next/font/local";

// Geist Mono only for the LaTeX source and keyboard keys.
export const geistMono = Geist_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist-mono",
});

// Schibsted Grotesk for all UI text.
export const schibsted = Schibsted_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-schibsted",
});

// Newsreader for headings, the wordmark and the score.
export const newsreader = Newsreader({
  subsets: ["latin"],
  display: "swap",
  axes: ["opsz"],
  variable: "--font-newsreader",
});

// Latin Modern Roman, the same design as the Computer Modern his LaTeX CV
// renders in. Only the CV preview uses it. Subset and license notes: src/fonts/latin-modern/.
export const lmRoman = localFont({
  src: [
    { path: "../fonts/latin-modern/ourjob-lmsubset-roman-regular.woff2", weight: "400", style: "normal" },
    { path: "../fonts/latin-modern/ourjob-lmsubset-roman-italic.woff2", weight: "400", style: "italic" },
    { path: "../fonts/latin-modern/ourjob-lmsubset-roman-bold.woff2", weight: "700", style: "normal" },
    { path: "../fonts/latin-modern/ourjob-lmsubset-roman-bolditalic.woff2", weight: "700", style: "italic" },
  ],
  display: "swap",
  variable: "--font-lm-roman",
  preload: false,
});

export const lmCaps = localFont({
  src: "../fonts/latin-modern/ourjob-lmsubset-caps-regular.woff2",
  display: "swap",
  variable: "--font-lm-caps",
  preload: false,
});

export const fontVariables = [
  geistMono.variable,
  schibsted.variable,
  newsreader.variable,
  lmRoman.variable,
  lmCaps.variable,
].join(" ");
