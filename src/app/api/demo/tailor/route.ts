import { NextResponse } from "next/server";
import type { TailorResult } from "@/components/tailor/tailor-view";
import { ApiError, errorResponse } from "@/lib/api";
import { demoAccess, recordDemoRun } from "@/lib/demo/service";
import { tailorDemo } from "@/lib/demo/tailor";
import { dbCacheStore, getLLMProvider } from "@/lib/llm";

export const maxDuration = 120;

const DEADLINE_MS = Number(process.env.TAILOR_DEADLINE_MS) || 90_000;

export type DemoEvent =
  | { type: "stage"; stage: "reading" | "tailoring" | "checking" }
  | { type: "done"; result: TailorResult; left: number }
  | { type: "error"; error: string; status: number };

/**
 * POST { jd }, no sign-in: tailors the fictional Nadia Chowdhury profile to
 * the pasted post on the deployment's key. Only the post and the fictional
 * profile reach Gemini. Nothing is saved but a row for the limits. Streams
 * JSON lines like /api/tailor, and "done" carries the result itself.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { jd?: unknown } | null;
    const jd = typeof body?.jd === "string" ? body.jd.trim() : "";
    if (jd.length < 80) throw new ApiError(400, "Paste the whole job post. That looks too short to tailor to.");
    if (jd.length > 20_000) throw new ApiError(400, "That post is longer than 20,000 characters. Paste only the job post.");
    const access = await demoAccess(req.headers);
    if (!access.live) {
      throw new ApiError(
        403,
        access.reason === "region"
          ? "Live runs are not available in your region. Open one of the examples instead."
          : "Live runs are off on this deployment. Open one of the examples instead.",
      );
    }
    if (!access.ok) throw new ApiError(429, access.message);
    await recordDemoRun(access.visitor);
    const left = access.left - 1;

    const enc = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        const send = (e: DemoEvent) => {
          if (!closed) controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
        };
        const deadline = new AbortController();
        const timer = setTimeout(
          () =>
            deadline.abort(
              new ApiError(504, "Tailoring took too long and was stopped. Gemini is slow right now; try an example."),
            ),
          DEADLINE_MS,
        );
        req.signal.addEventListener("abort", () => deadline.abort(new ApiError(499, "The request was closed.")));
        try {
          const stopped = new Promise<never>((_, reject) =>
            deadline.signal.addEventListener("abort", () => reject(deadline.signal.reason)),
          );
          const result = await Promise.race([
            tailorDemo(jd, {
              provider: getLLMProvider("standard"),
              cache: dbCacheStore,
              onStage: (stage) => send({ type: "stage", stage }),
              signal: deadline.signal,
            }),
            stopped,
          ]);
          send({ type: "done", result, left });
        } catch (e) {
          const res = errorResponse(e);
          const { error } = (await res.json()) as { error: string };
          send({ type: "error", error, status: res.status });
        } finally {
          clearTimeout(timer);
          closed = true;
          controller.close();
        }
      },
    });
    return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
  } catch (e) {
    return e instanceof Response ? e : errorResponse(e);
  }
}

export function GET() {
  return NextResponse.json({ error: "Use POST." }, { status: 405 });
}
