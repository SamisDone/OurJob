import { cn } from "@/lib/utils";

/** OurJob has no logo mark: the name is set in type. */
export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("font-heading text-base font-semibold tracking-tight", className)}>OurJob</span>;
}
