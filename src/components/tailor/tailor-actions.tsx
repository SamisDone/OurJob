"use client";

import { CircleAlert, Pencil, RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type RetailorChoice = { pages: 1 | 2; tone: "concise" | "detailed"; emphasis?: string };
export type Place = { id: string; label: string; kind: "role" | "project" };
export type EditableGroup = { where: string; items: { ref: string; text: string }[] };

async function patchJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const out = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !out) throw new Error(out?.error ?? "The server did not answer. Try again.");
  return out;
}

/** "Tailor again" with length, tone and emphasis. The same job post; his current profile. */
export function RetailorDialog({ current, onRun }: { current: RetailorChoice; onRun: (o: RetailorChoice) => void }) {
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState(current.pages);
  const [tone, setTone] = useState(current.tone);
  const [emphasis, setEmphasis] = useState(current.emphasis ?? "");
  const emphasisId = useId();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setPages(current.pages);
          setTone(current.tone);
          setEmphasis(current.emphasis ?? "");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <RotateCw data-icon="inline-start" />
          Tailor again
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Tailor again</DialogTitle>
          <DialogDescription>
            The same job post, with your profile as it is now. This CV stays in your history.
          </DialogDescription>
        </DialogHeader>
        <form
          id="retailor-form"
          onSubmit={(e) => {
            e.preventDefault();
            setOpen(false);
            onRun({ pages, tone, emphasis: emphasis.trim() || undefined });
          }}
        >
          <FieldGroup>
            <FieldSet>
              <FieldLegend variant="label">Length</FieldLegend>
              <ToggleGroup
                type="single"
                variant="outline"
                value={String(pages)}
                onValueChange={(v) => v && setPages(v === "2" ? 2 : 1)}
                aria-label="Length"
              >
                <ToggleGroupItem value="1">1 page</ToggleGroupItem>
                <ToggleGroupItem value="2">2 pages</ToggleGroupItem>
              </ToggleGroup>
            </FieldSet>
            <FieldSet>
              <FieldLegend variant="label">Tone</FieldLegend>
              <ToggleGroup
                type="single"
                variant="outline"
                value={tone}
                onValueChange={(v) => v && setTone(v as RetailorChoice["tone"])}
                aria-label="Tone"
              >
                <ToggleGroupItem value="concise">Concise</ToggleGroupItem>
                <ToggleGroupItem value="detailed">Detailed</ToggleGroupItem>
              </ToggleGroup>
            </FieldSet>
            <Field>
              <FieldLabel htmlFor={emphasisId}>Emphasis (optional)</FieldLabel>
              <Input
                id={emphasisId}
                value={emphasis}
                maxLength={200}
                onChange={(e) => setEmphasis(e.target.value)}
                placeholder="Lead with projects"
              />
              <FieldDescription>Changes what comes first and which projects are picked. Never the facts.</FieldDescription>
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="retailor-form">
            Tailor again
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const CATEGORIES = [
  ["language", "Language"],
  ["framework", "Framework"],
  ["library", "Library"],
  ["database", "Database"],
  ["cloud", "Cloud service"],
  ["tool", "Tool"],
  ["practice", "Practice"],
  ["domain", "Domain"],
  ["soft", "Working style"],
] as const;
type Category = (typeof CATEGORIES)[number][0];

/**
 * "I have this" on a missing keyword: where he used it and one line about it.
 * Saved to his profile (the skill, that role's tech, his line as a bullet),
 * then the CV is tailored again.
 */
export function HaveThisSheet({
  term,
  places,
  onOpenChange,
  onSaved,
}: {
  /** The keyword; null when closed. */
  term: string | null;
  places: Place[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [itemId, setItemId] = useState("");
  const [line, setLine] = useState("");
  const [category, setCategory] = useState<Category>("tool");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { place: useId(), line: useId(), category: useId() };
  const roles = places.filter((p) => p.kind === "role");
  const projects = places.filter((p) => p.kind === "project");
  const ready = !!itemId && line.trim().length >= 10 && !saving;

  const save = async () => {
    if (!term || !ready) return;
    setSaving(true);
    setError(null);
    try {
      await patchJson("/api/profile", {
        ops: [{ op: "addUsedSkill", name: term, category, itemId, text: line.trim() }],
      });
      toast(`Added ${term} to your profile.`);
      onOpenChange(false);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "It was not saved. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={term !== null}
      onOpenChange={(o) => {
        if (!o) {
          setItemId("");
          setLine("");
          setError(null);
        }
        onOpenChange(o);
      }}
    >
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Where have you used {term}?</SheetTitle>
          <SheetDescription>
            This adds {term} to your profile with your own line, then tailors this CV again. Your CV only says what your
            profile says.
          </SheetDescription>
        </SheetHeader>
        <form
          className="px-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <FieldGroup>
            {error && (
              <Alert variant="destructive" role="alert">
                <CircleAlert />
                <AlertTitle>{term} was not added.</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Field>
              <FieldLabel htmlFor={ids.place}>Role or project</FieldLabel>
              <Select value={itemId} onValueChange={setItemId}>
                <SelectTrigger id={ids.place} className="w-full">
                  <SelectValue placeholder="Pick one" />
                </SelectTrigger>
                <SelectContent>
                  {roles.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Roles</SelectLabel>
                      {roles.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {projects.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Projects</SelectLabel>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.line}>What you did with it</FieldLabel>
              <Textarea
                id={ids.line}
                value={line}
                maxLength={300}
                onChange={(e) => setLine(e.target.value)}
                className="min-h-20"
              />
              <FieldDescription>
                One line, as it should read on your CV. It is added to that role or project in your profile.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.category}>It is a</FieldLabel>
              <Select value={category} onValueChange={(v) => setCategory(v as Category)}>
                <SelectTrigger id={ids.category} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>Decides which skills group it goes under.</FieldDescription>
            </Field>
          </FieldGroup>
        </form>
        <SheetFooter className="flex-row justify-end gap-2 border-t p-4">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!ready} onClick={() => void save()}>
            {saving && <Spinner data-icon="inline-start" />}
            Add and tailor again
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Every bullet of the tailored CV, each editable in place. A save runs the
 * validator again on the server; wording that adds a fact is refused with
 * the reasons, and the bullet stays as it was.
 */
export function BulletEditor({ tailoringId, groups }: { tailoringId: string; groups: EditableGroup[] }) {
  return (
    <div className="max-w-3xl space-y-8">
      <p className="text-sm text-muted-foreground">
        Change the wording of any bullet. Each change is checked against your profile again, so it cannot add a number,
        skill or tool the bullet&apos;s source does not have.
      </p>
      {groups.map((g) => (
        <section key={g.where} aria-label={g.where} className="space-y-3">
          <h3 className="font-medium">{g.where}</h3>
          <ul className="space-y-3">
            {g.items.map((b) => (
              <BulletRow key={`${b.ref}:${b.text}`} tailoringId={tailoringId} bullet={b} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function BulletRow({ tailoringId, bullet }: { tailoringId: string; bullet: { ref: string; text: string } }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(bullet.text);
  const [saving, setSaving] = useState(false);
  const [reasons, setReasons] = useState<string[]>([]);
  const id = useId();

  const cancel = () => {
    setEditing(false);
    setText(bullet.text);
    setReasons([]);
  };
  const save = async () => {
    if (text.trim() === bullet.text) return cancel();
    setSaving(true);
    setReasons([]);
    try {
      const out = await patchJson<{ ok: boolean; reasons?: string[] }>(`/api/tailor/${tailoringId}`, {
        op: "editBullet",
        ref: bullet.ref,
        text,
      });
      if (!out.ok) {
        setReasons(out.reasons ?? ["This wording was not saved."]);
        return;
      }
      toast("Saved. The LaTeX and the score are updated.");
      setEditing(false);
      router.refresh();
    } catch (e) {
      setReasons([e instanceof Error ? e.message : "It was not saved. Try again."]);
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <li className="flex items-start gap-3">
        <p className="min-w-0 flex-1 pt-1.5 text-sm">{bullet.text}</p>
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)} aria-label={`Edit: ${bullet.text}`}>
          <Pencil data-icon="inline-start" />
          Edit
        </Button>
      </li>
    );
  }
  return (
    <li className="space-y-2">
      <label htmlFor={id} className="sr-only">
        Bullet text
      </label>
      <Textarea
        id={id}
        value={text}
        autoFocus
        maxLength={600}
        aria-invalid={reasons.length > 0 || undefined}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void save();
          if (e.key === "Escape") cancel();
        }}
        className="min-h-20"
      />
      {reasons.length > 0 && (
        <Alert variant="destructive" role="alert">
          <CircleAlert />
          <AlertTitle>This wording was not saved.</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-4">
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={cancel} disabled={saving}>
          Cancel
        </Button>
        <Button size="sm" onClick={() => void save()} disabled={saving || !text.trim()}>
          {saving && <Spinner data-icon="inline-start" />}
          Save
        </Button>
      </div>
    </li>
  );
}
