"use client";

import { useState, type ReactNode } from "react";
import { TailorPaste, TailorWorking } from "./tailor-view";
import { useTailorRun } from "./use-tailor-run";

/** Paste, then the three named steps, then the saved tailoring. */
export function TailorWorkspace({
  recent,
  initialPost = "",
  jobId,
  notice,
  disabled = false,
}: {
  recent?: ReactNode;
  initialPost?: string;
  /** The feed job the post came from, so the saved CV is linked to it. */
  jobId?: string;
  /** Above the job post: why tailoring cannot start yet (no key). */
  notice?: ReactNode;
  disabled?: boolean;
}) {
  const { step, error, run } = useTailorRun();
  const [text, setText] = useState(initialPost);

  if (step !== null) return <TailorWorking step={step} />;
  return (
    <TailorPaste
      key={error ?? "paste"}
      initial={text}
      error={error}
      onSubmit={(jd) => {
        setText(jd);
        void run({ jd, jobId: jobId ?? null });
      }}
      below={recent}
      above={notice}
      disabled={disabled}
    />
  );
}
