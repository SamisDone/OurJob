import { Page } from "@/components/shell/page-states";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Shown in the main area from a click in the rail or bottom bar until the
 * next page arrives. Pages have no route loading boundary: a first load
 * arrives whole (DECISIONS.md, 2026-12-05, "No route loading boundary").
 */
export function PageSkeleton() {
  return (
    <Page>
      <div aria-busy aria-label="Loading" role="status">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="mt-2 h-4 w-72 max-w-full" />
        <div className="mt-8 space-y-8">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}
