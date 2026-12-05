"use client";

import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, Building2, Ellipsis, Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { LoadError } from "@/components/load-error";
import { Page, PageHeader } from "@/components/shell/page-states";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { CompanyRow } from "@/lib/companies/manage";
import { cn } from "@/lib/utils";
import { AddCompanyDialog, type CompaniesApi } from "./add-company";
import { companiesApi } from "./api";

const DESCRIPTION = "Companies whose own job boards the daily search checks, and where each one came from.";
const PAGE_SIZE = 50;
const DAY = 86_400_000;

export const DISCOVERED_LABEL: Record<CompanyRow["discoveredVia"], string> = {
  seed: "Starter list",
  remoteintech: "Remote in Tech list",
  board_apply_link: "Apply link on a job board",
  hn: "Hacker News",
  manual: "Added by hand",
  aggregator: "Seen on a job board",
};

/** The same, as a line under the name where the column is hidden (768 to 1279 px). */
const DISCOVERED_LINE: Record<CompanyRow["discoveredVia"], string> = {
  seed: "Found through the starter list",
  remoteintech: "Found through the Remote in Tech list",
  board_apply_link: "Found through an apply link on a job board",
  hn: "Found through Hacker News",
  manual: "Added by hand",
  aggregator: "Seen on a job board",
};

/** "Today", "Yesterday", "3 days ago", or "Not yet". */
export function formatChecked(iso: string | null, now: Date): string {
  if (!iso) return "Not yet";
  const days = Math.floor(now.getTime() / DAY) - Math.floor(Date.parse(iso) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

const hostOf = (url: string | null) => {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

const rolesText = (c: CompanyRow) =>
  !c.ats ? "Unknown" : c.openRoles === null ? "Not checked yet" : `${c.openRoles} open`;

type Filter = "boards" | "all";
/** Open roles, last checked and found via move under the name on phones. */
const PHONE_HIDDEN = new Set(["board", "roles", "checked"]);
/** Below 1280 px "Found through" moves under the name, so the company column keeps room for its badges. */
const NARROW_HIDDEN = new Set(["via"]);

const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel() });
const helper = createColumnHelper<typeof features, CompanyRow>();

export function CompaniesView({
  companies: initial,
  isOwner,
  now,
  api = companiesApi,
  initialQuery = "",
}: {
  companies: CompanyRow[];
  isOwner: boolean;
  now: Date;
  api?: CompaniesApi;
  /** From ?q= (the command palette): the search box starts with it, over all companies. */
  initialQuery?: string;
}) {
  const [companies, setCompanies] = useState(initial);
  const [filter, setFilter] = useState<Filter>(initialQuery ? "all" : "boards");
  const [query, setQuery] = useState(initialQuery);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [removing, setRemoving] = useState<CompanyRow | null>(null);

  const patch = (id: string, change: Partial<CompanyRow>) =>
    setCompanies((all) => all.map((c) => (c.id === id ? { ...c, ...change } : c)));

  const counts = useMemo(() => ({ boards: companies.filter((c) => c.ats).length, all: companies.length }), [companies]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return companies.filter(
      (c) =>
        (filter === "all" || c.ats) &&
        (!q || c.name.toLowerCase().includes(q) || (hostOf(c.website) ?? "").includes(q)),
    );
  }, [companies, filter, query]);

  async function change(
    c: CompanyRow,
    body: Parameters<CompaniesApi["update"]>[1],
    local: Partial<CompanyRow>,
    done: string,
  ) {
    const before = { ...c };
    patch(c.id, local);
    try {
      await api.update(c.id, body);
      toast(done);
    } catch (e) {
      patch(c.id, before);
      toast.error(e instanceof Error ? e.message : "That did not save. Try again.");
    }
  }

  const hide = (c: CompanyRow, hidden: boolean) =>
    change(c, { hidden }, { hiddenForYou: hidden }, hidden ? "Hidden from your feed." : "Shown in your feed again.");

  async function remove(c: CompanyRow) {
    setRemoving(null);
    try {
      await api.remove(c.id);
      setCompanies((all) => all.filter((x) => x.id !== c.id));
      toast(`${c.name} removed.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That did not remove it. Try again.");
    }
  }

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor((c) => c.name.toLowerCase(), {
          id: "name",
          header: "Company",
          cell: ({ row }) => {
            const c = row.original;
            const host = hostOf(c.website);
            return (
              <div className="flex min-w-0 flex-col gap-1 py-1">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[15px] font-medium">{c.name}</span>
                  {c.muted && <Badge variant="secondary">Not checked</Badge>}
                  {c.paused && !c.muted && <Badge variant="warning">Paused after errors</Badge>}
                  {c.ats && !c.boardConfirmed && <Badge variant="outline">Board not confirmed</Badge>}
                  {c.staffingAgency && <Badge variant="outline">Staffing agency</Badge>}
                  {c.hiddenForYou && <Badge variant="outline">Hidden for you</Badge>}
                </div>
                {host && (
                  <a
                    href={c.website!}
                    target="_blank"
                    rel="noopener"
                    className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline"
                  >
                    {host}
                  </a>
                )}
                <p className="hidden text-sm text-muted-foreground md:block xl:hidden">
                  {DISCOVERED_LINE[c.discoveredVia]}
                </p>
                {/* Phones: the board, roles and last check under the name. */}
                <p className="text-sm text-muted-foreground md:hidden">
                  {c.ats
                    ? `${c.ats}, ${rolesText(c).toLowerCase()}, checked ${formatChecked(c.lastChecked, now).toLowerCase()}`
                    : "No job board found"}
                </p>
              </div>
            );
          },
        }),
        helper.accessor((c) => c.ats ?? undefined, {
          id: "board",
          header: "Job board",
          enableSorting: false,
          cell: ({ row }) => {
            const c = row.original;
            return c.ats && c.boardUrl ? (
              <a href={c.boardUrl} target="_blank" rel="noopener" className="underline underline-offset-4">
                {c.ats}
              </a>
            ) : (
              <span className="text-muted-foreground">None found</span>
            );
          },
        }),
        helper.accessor((c) => c.openRoles ?? undefined, {
          id: "roles",
          header: "Open roles",
          sortUndefined: "last",
          cell: ({ row }) => (
            <span className={cn(row.original.openRoles === null && "text-muted-foreground")}>
              {row.original.openRoles ?? (row.original.ats ? "Not checked yet" : "Unknown")}
            </span>
          ),
        }),
        helper.accessor((c) => (c.lastChecked ? Date.parse(c.lastChecked) : undefined), {
          id: "checked",
          header: "Last checked",
          sortUndefined: "last",
          cell: ({ row }) => (
            <time
              dateTime={row.original.lastChecked ?? undefined}
              className={cn(!row.original.lastChecked && "text-muted-foreground")}
            >
              {formatChecked(row.original.lastChecked, now)}
            </time>
          ),
        }),
        helper.accessor((c) => DISCOVERED_LABEL[c.discoveredVia], {
          id: "via",
          header: "Found through",
          enableSorting: false,
          cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
        }),
        helper.display({
          id: "actions",
          header: () => <span className="sr-only">Actions</span>,
          cell: ({ row }) => {
            const c = row.original;
            return (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={`Actions for ${c.name}`}>
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onSelect={() => hide(c, !c.hiddenForYou)}>
                    {c.hiddenForYou ? "Show in my feed" : "Hide from my feed"}
                  </DropdownMenuItem>
                  {isOwner && (
                    <>
                      <DropdownMenuSeparator />
                      {c.ats && !c.boardConfirmed && (
                        <DropdownMenuItem
                          onSelect={() =>
                            change(c, { confirmBoard: true }, { boardConfirmed: true }, "Job board confirmed.")
                          }
                        >
                          Confirm job board
                        </DropdownMenuItem>
                      )}
                      {c.ats && c.paused && !c.muted && (
                        <DropdownMenuItem
                          onSelect={() =>
                            change(c, { resume: true }, { paused: false }, "It is checked again from the next search.")
                          }
                        >
                          Check again
                        </DropdownMenuItem>
                      )}
                      {c.ats && (
                        <DropdownMenuItem
                          onSelect={() =>
                            change(
                              c,
                              { muted: !c.muted },
                              { muted: !c.muted },
                              c.muted ? "It is checked again from the next search." : "Checking stopped.",
                            )
                          }
                        >
                          {c.muted ? "Start checking" : "Stop checking"}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(c)}>
                        Remove
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            );
          },
        }),
      ]),
    // hide and change close over state setters only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [now, isOwner],
  );

  const table = useTable({
    features,
    columns,
    data: visible,
    getRowId: (c) => c.id,
    initialState: { sorting: [{ id: "name", desc: false }] },
    enableSortingRemoval: false,
  });
  const rows = table.getRowModel().rows;

  return (
    <Page wide>
      <PageHeader
        title="Companies"
        description={DESCRIPTION}
        actions={
          isOwner && (
            <AddCompanyDialog
              api={api}
              onAdded={(row) => setCompanies((all) => [row, ...all.filter((c) => c.id !== row.id)])}
              trigger={
                <Button>
                  <Plus data-icon="inline-start" />
                  Add a company
                </Button>
              }
            />
          )
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="Show"
          value={filter}
          onValueChange={(v) => {
            if (!v) return;
            setFilter(v as Filter);
            setShown(PAGE_SIZE);
          }}
          className="flex-wrap"
        >
          <ToggleGroupItem value="boards" className="gap-2 px-3">
            With a job board
            <span className="text-xs text-muted-foreground">{counts.boards}</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="all" className="gap-2 px-3">
            All
            <span className="text-xs text-muted-foreground">{counts.all}</span>
          </ToggleGroupItem>
        </ToggleGroup>
        <InputGroup className="lg:w-72">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Find a company"
            placeholder="Find a company"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE_SIZE);
            }}
          />
        </InputGroup>
      </div>

      {rows.length === 0 ? (
        <Empty className="border border-dashed py-16">
          <EmptyHeader>
            <EmptyTitle>
              {query.trim() ? `No company matches “${query.trim()}”.` : "No company has a job board yet."}
            </EmptyTitle>
            <EmptyDescription>
              {filter === "boards"
                ? "Only companies with a job board are shown. Try All, or another name."
                : "Try another name or part of the website address."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border">
            <Table className="text-sm">
              <TableHeader className="bg-muted/50">
                {table.getHeaderGroups().map((group) => (
                  <TableRow key={group.id} className="hover:bg-transparent">
                    {group.headers.map((header) => {
                      const sorted = header.column.getIsSorted();
                      return (
                        <TableHead
                          key={header.id}
                          aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                          className={cn(
                            "h-11 px-4 text-muted-foreground",
                            PHONE_HIDDEN.has(header.column.id) && "hidden md:table-cell",
                            NARROW_HIDDEN.has(header.column.id) && "hidden xl:table-cell",
                            header.column.id === "name" && "w-full min-w-56",
                            header.column.id === "actions" && "w-14",
                          )}
                        >
                          {header.column.getCanSort() ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="-ml-2.5 font-medium text-muted-foreground"
                              onClick={header.column.getToggleSortingHandler()}
                            >
                              <table.FlexRender header={header} />
                              {sorted === "asc" ? <ArrowUp /> : sorted === "desc" ? <ArrowDown /> : <ArrowUpDown />}
                            </Button>
                          ) : (
                            <table.FlexRender header={header} />
                          )}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {rows.slice(0, shown).map((row) => (
                  <TableRow key={row.id}>
                    {row.getAllCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          "h-14 px-4",
                          PHONE_HIDDEN.has(cell.column.id) && "hidden md:table-cell",
                          NARROW_HIDDEN.has(cell.column.id) && "hidden xl:table-cell",
                          cell.column.id === "name" && "max-w-0 min-w-56 whitespace-normal",
                          cell.column.id === "actions" && "pr-2 pl-0 text-right",
                        )}
                      >
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="mt-4 flex flex-col items-start gap-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite">
              Showing {Math.min(shown, rows.length)} of {rows.length}
            </p>
            {shown < rows.length && (
              <Button variant="outline" onClick={() => setShown((n) => n + PAGE_SIZE)}>
                Show {Math.min(PAGE_SIZE, rows.length - shown)} more
              </Button>
            )}
          </div>
        </>
      )}

      <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the company and its jobs from OurJob for everyone. If someone saved one of its jobs or
              tailored a CV for one, it stays; stop checking it instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => removing && remove(removing)}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}

/** No companies at all: a new deployment before its first search. */
export function CompaniesEmpty({ isOwner, api = companiesApi }: { isOwner: boolean; api?: CompaniesApi }) {
  const router = useRouter();
  return (
    <Page wide>
      <PageHeader title="Companies" description={DESCRIPTION} />
      <Empty className="border border-dashed py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Building2 />
          </EmptyMedia>
          <EmptyTitle>No companies yet.</EmptyTitle>
          <EmptyDescription>
            The first daily search adds the starter list, and companies are added from job boards after that.
          </EmptyDescription>
        </EmptyHeader>
        {isOwner && (
          <EmptyContent>
            <AddCompanyDialog
              api={api}
              onAdded={() => router.refresh()}
              trigger={<Button variant="outline">Add a company</Button>}
            />
          </EmptyContent>
        )}
      </Empty>
    </Page>
  );
}

export function CompaniesSkeleton() {
  return (
    <Page wide>
      <div aria-busy aria-label="Loading companies">
        <div className="mb-8 space-y-2.5">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-5 w-[28rem] max-w-full" />
        </div>
        <div className="mb-4 flex gap-2">
          {[150, 64].map((w) => (
            <Skeleton key={w} className="h-8" style={{ width: w }} />
          ))}
        </div>
        <div className="overflow-hidden rounded-lg border">
          <div className="h-11 border-b bg-muted/50" />
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex h-16 items-center gap-6 border-b px-4 last:border-0">
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-48 max-w-full" />
                <Skeleton className="h-3.5 w-28" />
              </div>
              <Skeleton className="hidden h-4 w-20 md:block" />
              <Skeleton className="hidden h-4 w-16 md:block" />
              <Skeleton className="hidden h-4 w-20 md:block" />
              <Skeleton className="hidden h-4 w-28 md:block" />
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}

export function CompaniesLoadError() {
  const router = useRouter();
  return <CompaniesError onRetry={() => router.refresh()} />;
}

export function CompaniesError({ onRetry }: { onRetry?: () => void }) {
  return (
    <Page wide>
      <PageHeader title="Companies" description={DESCRIPTION} />
      <LoadError title="The companies did not load." onRetry={onRetry}>
        The database did not answer in time. Try again in a moment.
      </LoadError>
    </Page>
  );
}
