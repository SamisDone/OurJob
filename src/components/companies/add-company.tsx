"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { CompanyRow } from "@/lib/companies/manage";
import type { DetectedBoard } from "@/lib/sources/detect";

export type Detection = {
  name: string;
  website: string | null;
  careersUrl: string | null;
  found: { board: DetectedBoard; ats: string; boardUrl: string; openRoles: number; confirmed: boolean } | null;
};

export type CompaniesApi = {
  detect(url: string): Promise<Detection>;
  add(input: {
    name: string;
    website: string | null;
    careersUrl: string | null;
    board: DetectedBoard;
  }): Promise<{ id: string; added: boolean }>;
  update(id: string, change: { hidden?: boolean; muted?: boolean; confirmBoard?: true; resume?: true }): Promise<void>;
  remove(id: string): Promise<void>;
};

const roles = (n: number) => (n === 1 ? "1 open role" : `${n} open roles`);

/**
 * Add a company (DESIGN.md 5.7): paste a careers page or website, see the job
 * board found there, name the company, then track it.
 */
export function AddCompanyDialog({
  api,
  trigger,
  onAdded,
}: {
  api: CompaniesApi;
  trigger: ReactNode;
  onAdded: (row: CompanyRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [result, setResult] = useState<Detection | null>(null);
  const [state, setState] = useState<"idle" | "finding" | "adding">("idle");
  const [error, setError] = useState<string | null>(null);
  const urlId = useId();
  const nameId = useId();

  const reset = () => {
    setUrl("");
    setName("");
    setResult(null);
    setState("idle");
    setError(null);
  };

  async function find(e: FormEvent) {
    e.preventDefault();
    if (!url.trim()) {
      setError("Paste the company's careers page or website.");
      return;
    }
    setState("finding");
    setError(null);
    setResult(null);
    try {
      const found = await api.detect(url.trim());
      setResult(found);
      setName(found.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That site could not be read. Try again.");
    } finally {
      setState("idle");
    }
  }

  async function track() {
    const found = result?.found;
    if (!result || !found) return;
    if (!name.trim()) {
      setError("Give the company a name.");
      return;
    }
    setState("adding");
    setError(null);
    try {
      const { id } = await api.add({
        name: name.trim(),
        website: result.website,
        careersUrl: result.careersUrl,
        board: found.board,
      });
      onAdded({
        id,
        name: name.trim(),
        website: result.website,
        ats: found.ats,
        boardUrl: found.boardUrl,
        boardConfirmed: true,
        openRoles: found.openRoles,
        lastChecked: null,
        discoveredVia: "manual",
        staffingAgency: false,
        paused: false,
        muted: false,
        hiddenForYou: false,
      });
      toast(`${name.trim()} added. The next daily search checks its job board.`);
      setOpen(false);
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not save. Try again.");
      setState("idle");
    }
  }

  const found = result?.found;
  const careersPage = found?.board.ats === "careers-jsonld";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a company</DialogTitle>
          <DialogDescription>
            Paste its careers page or website. OurJob reads job boards on Greenhouse, Lever, Ashby, Workable,
            SmartRecruiters and Recruitee, and careers pages that publish their jobs for search engines.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={find} className="space-y-6">
          <Field data-invalid={(!!error && !found) || undefined}>
            <FieldLabel htmlFor={urlId}>Careers page or website</FieldLabel>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id={urlId}
                inputMode="url"
                autoComplete="url"
                placeholder="acme.com/careers"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setResult(null);
                  setError(null);
                }}
                aria-invalid={(!!error && !found) || undefined}
              />
              <Button type="submit" variant={found ? "outline" : "default"} disabled={state !== "idle"}>
                {state === "finding" ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Looking
                  </>
                ) : (
                  "Find job board"
                )}
              </Button>
            </div>
            {error && !found && <FieldError>{error}</FieldError>}
          </Field>
        </form>

        <div aria-live="polite" className="space-y-6">
          {state === "finding" && (
            <p className="text-sm text-muted-foreground">Looking at the site. This can take up to 20 seconds.</p>
          )}

          {result && !found && (
            <div className="space-y-1.5">
              <p className="font-medium">No job board we can read was found there.</p>
              <p className="text-sm text-muted-foreground">
                If you know the address of its job board, paste that instead. Companies on other systems are not checked
                yet.
              </p>
            </div>
          )}

          {found && (
            <>
              <div className="space-y-1.5">
                <p className="font-medium">
                  {careersPage
                    ? `Found ${roles(found.openRoles)} on its careers page.`
                    : `Found a ${found.ats} board with ${roles(found.openRoles)}.`}
                </p>
                <p className="text-sm text-muted-foreground">
                  {careersPage
                    ? "The page publishes its jobs for search engines, so OurJob can read them each day."
                    : found.confirmed
                      ? "The company's own site links to it."
                      : `It is named “${found.board.slug}” but not linked from the company's site. Check it is theirs before you track it.`}{" "}
                  <a
                    href={found.boardUrl}
                    target="_blank"
                    rel="noopener"
                    className="text-foreground underline underline-offset-4"
                  >
                    {careersPage ? "Open the page" : "Open the board"}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </p>
              </div>
              <Field data-invalid={(!!error && !!found) || undefined}>
                <FieldLabel htmlFor={nameId}>Company name</FieldLabel>
                <Input
                  id={nameId}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  aria-invalid={(!!error && !!found) || undefined}
                />
                {error ? (
                  <FieldError>{error}</FieldError>
                ) : (
                  <FieldDescription>As it shows on job cards.</FieldDescription>
                )}
              </Field>
            </>
          )}
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          {found && (
            <Button onClick={track} disabled={state !== "idle"}>
              {state === "adding" && <Spinner data-icon="inline-start" />}
              Track this company
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
