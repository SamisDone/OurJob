"use client";

import {
  CircleAlert,
  ExternalLink,
  FileText,
  Inbox,
  MoreHorizontal,
  NotebookPen,
  RotateCw,
  Trash2,
} from "lucide-react";
import { LayoutGroup, motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Page, PageHeader } from "@/components/shell/page-states";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { formatMoved, NOTES_MAX, trackerColumns, type TrackerCard, type TrackerStatus } from "@/lib/jobs/tracker-view";
import { cn } from "@/lib/utils";

const DESCRIPTION = "Jobs you saved and applied to, from first look to offer.";
const labelOf = Object.fromEntries(trackerColumns.map((c) => [c.status, c.label])) as Record<TrackerStatus, string>;

export type TrackerApi = {
  /** Moves a card; "new" takes it off the board. Resolves to the stored date. */
  move: (id: string, status: TrackerStatus | "new", movedAt?: string | null) => Promise<string>;
  saveNotes: (id: string, notes: string) => Promise<void>;
};

/** The tracker: five columns, drag and drop, and a "Move to" menu on every card for the keyboard. */
export function TrackerView({
  cards: initialCards,
  now,
  timeZone,
  api = httpApi,
  tailorHref = (id) => `/tailor/${id}`,
}: {
  cards: TrackerCard[];
  now: Date;
  timeZone: string;
  api?: TrackerApi;
  /** Where a tailored CV opens. */
  tailorHref?: (tailoringId: string) => string;
}) {
  const [cards, setCards] = useState(initialCards);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<TrackerStatus | null>(null);
  const [notesFor, setNotesFor] = useState<TrackerCard | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const overflows = useOverflow(board);

  const columns = useMemo(
    () =>
      trackerColumns.map((col) => ({
        ...col,
        cards: cards
          .filter((c) => c.status === col.status)
          .sort((a, b) => (b.movedAt ?? "").localeCompare(a.movedAt ?? "")),
      })),
    [cards],
  );

  const patch = (id: string, change: Partial<TrackerCard>) =>
    setCards((all) => all.map((c) => (c.id === id ? { ...c, ...change } : c)));

  /** Optimistic: the card moves at once and moves back if the server says no. */
  const move = (card: TrackerCard, to: TrackerStatus | "new", movedAt: string | null = null, undo = true) => {
    if (to === card.status) return;
    const before = { status: card.status, movedAt: card.movedAt };
    if (to === "new") setCards((all) => all.filter((c) => c.id !== card.id));
    else patch(card.id, { status: to, movedAt: movedAt ?? new Date().toISOString() });
    api.move(card.id, to, movedAt).then(
      (stored) => to !== "new" && patch(card.id, { movedAt: stored }),
      () => {
        setCards((all) =>
          all.some((c) => c.id === card.id)
            ? all.map((c) => (c.id === card.id ? { ...c, ...before } : c))
            : [...all, card],
        );
        toast.error("That did not move. Try again.");
      },
    );
    if (!undo) return;
    const back = () => {
      if (to === "new") {
        setCards((all) => [...all, card]);
        api.move(card.id, before.status, before.movedAt).catch(() => {
          setCards((all) => all.filter((c) => c.id !== card.id));
          toast.error("That did not come back. Try again.");
        });
      } else move({ ...card, status: to }, before.status, before.movedAt, false);
    };
    toast(to === "new" ? "Removed from the tracker." : `Moved to ${labelOf[to]}.`, {
      action: { label: "Undo", onClick: back },
    });
  };

  return (
    <Page wide>
      <PageHeader title="Tracker" description={DESCRIPTION} />
      {overflows && (
        <p className="mb-3 hidden text-sm text-muted-foreground md:block">Scroll sideways to see all five columns.</p>
      )}
      <MotionConfig reducedMotion="user" transition={{ type: "tween", ease: [0.2, 0, 0, 1], duration: 0.22 }}>
        <LayoutGroup>
          <div
            ref={board}
            className="flex flex-col gap-6 md:snap-x md:snap-mandatory md:flex-row md:gap-4 md:overflow-x-auto md:pb-3"
          >
            {columns.map((col) => (
              <section
                key={col.status}
                aria-labelledby={`col-${col.status}`}
                onDragOver={(e) => {
                  if (!dragging) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (over !== col.status) setOver(col.status);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const card = cards.find((c) => c.id === dragging);
                  if (card) move(card, col.status);
                  setDragging(null);
                  setOver(null);
                }}
                className={cn(
                  "flex flex-col rounded-xl bg-muted/50 p-2 transition-shadow md:w-68 md:shrink-0 md:snap-start",
                  over === col.status && dragging && "ring-2 ring-ring/50",
                )}
              >
                <h2 id={`col-${col.status}`} className="flex items-center gap-2 px-2 pt-1 pb-3 text-sm font-medium">
                  {col.label}
                  <span className="text-muted-foreground">{col.cards.length}</span>
                </h2>
                {col.cards.length > 0 ? (
                  <ul className="flex flex-col gap-2" aria-labelledby={`col-${col.status}`}>
                    {col.cards.map((card) => (
                      <motion.li key={card.id} layout="position" layoutId={card.id}>
                        <Card
                          card={card}
                          now={now}
                          timeZone={timeZone}
                          dragging={dragging === card.id}
                          onDragStart={() => setDragging(card.id)}
                          onDragEnd={() => {
                            setDragging(null);
                            setOver(null);
                          }}
                          onMove={(to) => move(card, to)}
                          onNotes={() => setNotesFor(card)}
                          tailorHref={tailorHref}
                        />
                      </motion.li>
                    ))}
                  </ul>
                ) : (
                  <p className="min-h-16 rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground">
                    {col.empty}
                  </p>
                )}
              </section>
            ))}
          </div>
        </LayoutGroup>
      </MotionConfig>

      <NotesDialog
        card={notesFor}
        onOpenChange={(o) => !o && setNotesFor(null)}
        onSave={async (notes) => {
          if (!notesFor) return;
          await api.saveNotes(notesFor.id, notes);
          patch(notesFor.id, { notes: notes.trim() });
          setNotesFor(null);
          toast("Notes saved.");
        }}
      />
    </Page>
  );
}

function Card({
  card,
  now,
  timeZone,
  dragging,
  onDragStart,
  onDragEnd,
  onMove,
  onNotes,
  tailorHref,
}: {
  card: TrackerCard;
  now: Date;
  timeZone: string;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (to: TrackerStatus | "new") => void;
  onNotes: () => void;
  tailorHref: (tailoringId: string) => string;
}) {
  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", card.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      aria-label={`${card.title} at ${card.company}`}
      className={cn(
        "group/card relative rounded-lg border bg-card p-3 text-card-foreground md:cursor-grab md:active:cursor-grabbing",
        dragging && "opacity-50",
      )}
    >
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <h3 className="leading-snug font-medium">{card.title}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{card.company}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="-mt-1 -mr-1" aria-label={`Actions for ${card.title}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Move to</DropdownMenuLabel>
              {trackerColumns
                .filter((c) => c.status !== card.status)
                .map((c) => (
                  <DropdownMenuItem key={c.status} onSelect={() => onMove(c.status)}>
                    {c.label}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onNotes}>
              <NotebookPen />
              {card.notes ? "Edit notes" : "Add notes"}
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={card.url} target="_blank" rel="noreferrer">
                <ExternalLink />
                Open posting
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => onMove("new")}>
              <Trash2 />
              Remove from tracker
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {(card.status === "applied" || card.postClosed) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {card.status === "applied" && <Badge variant="success">Applied</Badge>}
          {card.postClosed && <Badge variant="outline">Post closed</Badge>}
        </div>
      )}

      {card.notes && (
        <button
          type="button"
          onClick={onNotes}
          className="mt-2 line-clamp-3 w-full text-left text-sm whitespace-pre-line outline-none hover:underline focus-visible:underline"
        >
          <span className="sr-only">Notes: </span>
          {card.notes}
          <span className="sr-only">. Edit notes</span>
        </button>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
        <span className="text-muted-foreground">{formatMoved(card.movedAt, now, timeZone)}</span>
        {card.tailoringId ? (
          <Link
            href={tailorHref(card.tailoringId)}
            className="inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline"
          >
            <FileText className="size-3.5" aria-hidden />
            Tailored CV
          </Link>
        ) : (
          <Link
            href={`/tailor?job=${encodeURIComponent(card.id)}`}
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Tailor a CV
          </Link>
        )}
      </div>
    </article>
  );
}

function NotesDialog({
  card,
  onOpenChange,
  onSave,
}: {
  card: TrackerCard | null;
  onOpenChange: (open: boolean) => void;
  onSave: (notes: string) => Promise<void>;
}) {
  return (
    <Dialog open={card !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {card && <NotesForm key={card.id} card={card} onCancel={() => onOpenChange(false)} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  );
}

function NotesForm({
  card,
  onCancel,
  onSave,
}: {
  card: TrackerCard;
  onCancel: () => void;
  onSave: (notes: string) => Promise<void>;
}) {
  const [text, setText] = useState(card.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="contents"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setError(null);
        try {
          await onSave(text);
        } catch {
          setError("Your notes did not save. Try again.");
        } finally {
          setSaving(false);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>Notes</DialogTitle>
        <DialogDescription>
          {card.title} at {card.company}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="tracker-notes" className="sr-only">
          Notes
        </Label>
        <Textarea
          id="tracker-notes"
          value={text}
          maxLength={NOTES_MAX}
          onChange={(e) => setText(e.target.value)}
          placeholder="Who you spoke to, dates, what they asked"
          className="min-h-32"
          aria-invalid={!!error}
          aria-describedby={error ? "tracker-notes-error" : undefined}
        />
        {error && (
          <p id="tracker-notes-error" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Spinner data-icon="inline-start" />}
          Save notes
        </Button>
      </DialogFooter>
    </form>
  );
}

/** True when the board is wider than its box, so the sideways note shows only when it is needed. */
function useOverflow(ref: React.RefObject<HTMLElement | null>) {
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return overflows;
}

const httpApi: TrackerApi = {
  async move(id, status, movedAt) {
    const res = await fetch(`/api/jobs/${encodeURIComponent(id)}/track`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status, movedAt }),
    });
    if (!res.ok) throw new Error(`Move answered ${res.status}`);
    return ((await res.json()) as { movedAt: string }).movedAt;
  },
  async saveNotes(id, notes) {
    const res = await fetch(`/api/jobs/${encodeURIComponent(id)}/track`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ notes }),
    });
    if (!res.ok) throw new Error(`Notes answered ${res.status}`);
  },
};

/** The tracker before anything is saved. */
export function TrackerEmpty() {
  return (
    <Page wide>
      <PageHeader title="Tracker" description={DESCRIPTION} />
      <Empty className="border border-dashed py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Inbox />
          </EmptyMedia>
          <EmptyTitle>Nothing tracked yet.</EmptyTitle>
          <EmptyDescription>
            Save a job on Today and it lands here in Saved. Move it along as you apply, interview and hear back.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline">
            <Link href="/today">Go to Today</Link>
          </Button>
        </EmptyContent>
      </Empty>
    </Page>
  );
}

/** The tracker while it loads: five columns in skeletons. */
export function TrackerSkeleton() {
  return (
    <Page wide>
      <div aria-busy aria-label="Loading the tracker">
        <div className="mb-8 space-y-2.5">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-5 w-96 max-w-full" />
        </div>
        <div className="flex flex-col gap-6 md:flex-row md:gap-4 md:overflow-hidden">
          {[3, 2, 1, 0, 1].map((n, i) => (
            <div key={i} className="rounded-xl bg-muted/50 p-2 md:w-68 md:shrink-0">
              <Skeleton className="mx-2 mt-1 mb-3 h-4 w-20" />
              <div className="flex flex-col gap-2">
                {Array.from({ length: n }, (_, j) => (
                  <div key={j} className="space-y-2 rounded-lg border bg-card p-3">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="mt-3 h-3.5 w-28" />
                  </div>
                ))}
                {n === 0 && <Skeleton className="h-16 w-full" />}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}

/** TrackerError for the real page: Try again reloads the board from the server. */
export function TrackerLoadError() {
  const router = useRouter();
  return <TrackerError onRetry={() => router.refresh()} />;
}

export function TrackerError({ onRetry }: { onRetry?: () => void }) {
  return (
    <Page wide>
      <PageHeader title="Tracker" description={DESCRIPTION} />
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>The tracker did not load.</AlertTitle>
        <AlertDescription>
          The database did not answer in time. Your jobs are safe; try again in a moment.
        </AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RotateCw data-icon="inline-start" />
            Try again
          </Button>
        </AlertAction>
      </Alert>
    </Page>
  );
}
