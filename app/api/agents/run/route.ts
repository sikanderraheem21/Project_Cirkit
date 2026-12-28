import { demoModeFromEnv } from "@/lib/agents/tutor";
import { runStage } from "@/lib/agents/orchestrator";
import { AgentEventSchema, RunRequestSchema, type AgentEvent } from "@/lib/agents/run-schema";
import { readJson } from "@/lib/http/read-limited";
import { allowAi, allowWork } from "@/lib/http/request-limits";

/** A live stage is a few model turns; tests take a few seconds of simulation. */
export const maxDuration = 120;

/** Code (16 KB, doubled by JSON escaping), a netlist and a plan. */
const MAX_BODY_BYTES = 96 * 1024;

/** Pause between recorded demo events, so the student can watch the lab fill in. */
const DEMO_PAUSE_MS = 350;

const encoder = new TextEncoder();
const sse = (event: AgentEvent) => encoder.encode(`data: ${JSON.stringify(event)}\n\n`);

/**
 * POST RunRequest → a stream of AgentEvents (Server-Sent Events), ending with "done".
 * The lab sends its state with each request; nothing is stored on the server.
 */
export async function POST(request: Request) {
  const read = await readJson(request, MAX_BODY_BYTES);
  const parsed = read.ok ? RunRequestSchema.safeParse(read.body) : null;
  if (!parsed?.success) {
    return Response.json(
      { ok: false, reason: "invalid", message: parsed?.error.issues[0]?.message },
      { status: read.ok ? 400 : read.reason === "tooBig" ? 413 : 400 },
    );
  }

  const demoMode = demoModeFromEnv();
  const allowed = await (demoMode ? allowWork(request) : allowAi(request));

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: AgentEvent) => {
        if (request.signal.aborted) return;
        // Everything a student sees passes the schema, including text the AI wrote.
        const checked = AgentEventSchema.safeParse(event);
        if (!checked.success) {
          console.warn("[agents] dropped an invalid event:", checked.error.issues[0]?.message);
          return;
        }
        controller.enqueue(sse(checked.data));
      };
      try {
        if (!allowed) {
          // Sent as an event, so the lab says "busy, try again" instead of "invalid".
          emit({ type: "error", reason: "busy" });
          emit({ type: "done", next: null, attempt: parsed.data.attempt });
          return;
        }
        await runStage(
          parsed.data,
          { demoMode, pauseMs: DEMO_PAUSE_MS, signal: request.signal },
          emit,
        );
      } catch (error) {
        console.error("[agents] stage failed:", error);
        emit({ type: "error", reason: "badReply" });
        emit({ type: "done", next: null, attempt: parsed.data.attempt });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
