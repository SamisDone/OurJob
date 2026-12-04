"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { LoadError } from "@/components/load-error";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyStatus, useRemoveKey, useSaveKey, type KeyStatus } from "@/lib/query/settings";

export const AI_STUDIO_KEYS_URL = "https://aistudio.google.com/apikey";

const added = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** The three steps to get a key, in plain words. */
export function KeySteps() {
  return (
    <ol className="list-decimal space-y-1.5 pl-5">
      <li>
        Open{" "}
        <a
          href={AI_STUDIO_KEYS_URL}
          target="_blank"
          rel="noreferrer"
          className="font-medium underline underline-offset-4"
        >
          Google AI Studio
          <ExternalLink className="ml-1 inline size-3.5 align-[-2px]" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>{" "}
        and sign in with any Google account.
      </li>
      <li>Select Create API key. Google&apos;s free tier is enough for OurJob.</li>
      <li>Copy the key and paste it below.</li>
    </ol>
  );
}

/**
 * His own Gemini key: the steps and a field when none is saved; the last 4
 * characters with Replace and Remove when one is. The key is checked with
 * Google before it is saved, and never shown again.
 */
export function GeminiKeyForm({ initial, onSaved }: { initial?: KeyStatus; onSaved?: () => void }) {
  const q = useKeyStatus(initial);
  const save = useSaveKey();
  const remove = useRemoveKey();
  const [value, setValue] = useState("");
  const [replacing, setReplacing] = useState(false);

  if (q.isPending) {
    return (
      <div aria-busy className="space-y-3">
        <Skeleton className="h-5 w-72" />
        <Skeleton className="h-9 w-full" />
      </div>
    );
  }
  if (q.isError) {
    return (
      <LoadError title="Your key settings did not load." onRetry={() => void q.refetch()}>
        {q.error.message}
      </LoadError>
    );
  }

  const status = q.data;
  if (status.saved && !replacing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          Key ending in <span className="font-medium">{status.hint}</span>
          {status.addedAt && (
            <span className="text-muted-foreground">, added {added.format(new Date(status.addedAt))}</span>
          )}
          .
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setReplacing(true)}>
            Replace
          </Button>
          <Button
            variant="ghost"
            disabled={remove.isPending}
            onClick={() => remove.mutate(undefined, { onSuccess: () => toast("Removed your key.") })}
          >
            Remove
          </Button>
        </div>
        {remove.isError && <LoadError title="The key was not removed.">{remove.error.message}</LoadError>}
      </div>
    );
  }

  const submit = () =>
    save.mutate(value, {
      onSuccess: () => {
        setValue("");
        setReplacing(false);
        toast("Saved your key.");
        onSaved?.();
      },
    });

  return (
    <div className="space-y-4">
      <KeySteps />
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) submit();
        }}
      >
        <Field data-invalid={save.isError || undefined}>
          <FieldLabel htmlFor="gemini-key-input">Gemini API key</FieldLabel>
          <Input
            id="gemini-key-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Paste your key"
            aria-invalid={save.isError || undefined}
          />
          {save.isError ? (
            <FieldError>{save.error.message}</FieldError>
          ) : (
            <FieldDescription>
              Checked with Google, then stored encrypted. Only used for your own profile, tailoring and job scores.
            </FieldDescription>
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!value.trim() || save.isPending}>
            {save.isPending ? "Checking the key" : "Save key"}
          </Button>
          {replacing && (
            <Button type="button" variant="ghost" onClick={() => setReplacing(false)}>
              Cancel
            </Button>
          )}
        </div>
      </form>
      <p className="text-sm text-muted-foreground">
        On Google&apos;s free tier, Google may use what you send to improve its products, and people at Google may read
        it. Turning on billing for your key in AI Studio stops that.{" "}
        <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">
          How OurJob handles your data
        </Link>
      </p>
    </div>
  );
}
