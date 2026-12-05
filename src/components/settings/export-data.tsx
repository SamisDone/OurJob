"use client";

import { Download } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { LoadError } from "@/components/load-error";
import { Button } from "@/components/ui/button";

const fileName = (res: Response) =>
  /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "ourjob-export.json";

/** Downloads everything OurJob stores about him as one JSON file. */
export function ExportData() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const download = () =>
    start(async () => {
      setError(null);
      try {
        const res = await fetch("/api/account/export");
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? "The export did not download. Try again.");
        }
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName(res);
        a.click();
        URL.revokeObjectURL(url);
        toast("Your data is downloading.");
      } catch (e) {
        setError(e instanceof Error ? e.message : "The export did not download. Try again.");
      }
    });
  return (
    <div className="space-y-4">
      <Button variant="outline" onClick={download} disabled={pending}>
        <Download data-icon="inline-start" />
        {pending ? "Preparing your file" : "Download my data"}
      </Button>
      <p className="max-w-prose text-sm text-muted-foreground">
        Your profile and its versions, search preferences, job matches and tracker, and every tailored CV with its
        LaTeX. Your Gemini key and the original CV files are left out.
      </p>
      {error && (
        <LoadError title="The export did not download." onRetry={download}>
          {error}
        </LoadError>
      )}
    </div>
  );
}
