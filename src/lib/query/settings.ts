"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

export type AiSettings = {
  tailorModel: "standard" | "thorough";
  models: { standard: string; thorough: string | null };
};

export function useAiSettings() {
  return useQuery({
    queryKey: queryKeys.settings.ai,
    queryFn: ({ signal }) => api<AiSettings>("/api/settings/ai", { signal }),
  });
}

export function useSaveTailorModel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tailorModel: AiSettings["tailorModel"]) =>
      api<AiSettings>("/api/settings/ai", { method: "PUT", json: { tailorModel } }),
    onMutate: async (tailorModel) => {
      await qc.cancelQueries({ queryKey: queryKeys.settings.ai });
      const prev = qc.getQueryData<AiSettings>(queryKeys.settings.ai);
      if (prev) qc.setQueryData(queryKeys.settings.ai, { ...prev, tailorModel });
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(queryKeys.settings.ai, ctx.prev),
    onSuccess: (r) => qc.setQueryData(queryKeys.settings.ai, r),
  });
}

export type KeyStatus = ({ saved: false } | { saved: true; hint: string; addedAt: string | null }) & {
  /** False only when the deployment uses the mock model (tests). */
  required?: boolean;
};

/** Whether he has saved his Gemini key, and its last 4 characters. */
export function useKeyStatus(initial?: KeyStatus) {
  return useQuery({
    queryKey: queryKeys.settings.key,
    queryFn: ({ signal }) => api<KeyStatus>("/api/settings/key", { signal }),
    initialData: initial,
  });
}

export function useSaveKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => api<KeyStatus>("/api/settings/key", { method: "PUT", json: { key } }),
    onSuccess: (r) => qc.setQueryData(queryKeys.settings.key, r),
  });
}

export function useRemoveKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<KeyStatus>("/api/settings/key", { method: "DELETE" }),
    onSuccess: (r) => qc.setQueryData(queryKeys.settings.key, r),
  });
}
