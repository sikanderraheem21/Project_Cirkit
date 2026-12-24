"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ExplainFailureReason,
  ExplainRequest,
  ExplainResponse,
  Explanation,
} from "@/lib/agents/schema";

export type ExplainState =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "done";
      explanation: Explanation;
      source: "demo" | "live";
      /** The code that was explained, to notice later edits. */
      code: string;
    }
  | { status: "error"; reason: ExplainFailureReason };

/** Asks /api/tutor/explain. A new request cancels the one before it. */
export function useExplain() {
  const [state, setState] = useState<ExplainState>({ status: "idle" });
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  const explain = useCallback(async (request: ExplainRequest) => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setState({ status: "loading" });
    try {
      const res = await fetch("/api/tutor/explain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
      // Our own server's reply, already checked there with ExplainResponseSchema.
      const data = (await res.json()) as ExplainResponse;
      if (controller.signal.aborted) return;
      setState(
        data.ok
          ? {
              status: "done",
              explanation: data.explanation,
              source: data.source,
              code: request.code,
            }
          : { status: "error", reason: data.reason },
      );
    } catch {
      if (!controller.signal.aborted) setState({ status: "error", reason: "offline" });
    }
  }, []);

  const close = useCallback(() => {
    pending.current?.abort();
    setState({ status: "idle" });
  }, []);

  return { state, explain, close };
}
