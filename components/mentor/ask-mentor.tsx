"use client";

import { LogIn, MessageCircleQuestion, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@/i18n/navigation";
import { useAgentRun } from "@/lib/agents/run-store";
import type { SafetyReport } from "@/lib/agents/run-schema";
import { MENTOR_LIMITS, type AskReason } from "@/lib/mentor/limits";
import type { ThreadSummary } from "@/lib/mentor/view";
import type { SafetyResult } from "@/lib/safety/checker";
import { useWorkspace } from "@/lib/workspace/store";
import { MentorThread } from "./mentor-thread";
import { ThreadLink } from "./thread-link";

type State = "loading" | "signedOut" | "notStudent" | "ready" | "offline";
type Problem = "tooMany" | "offline" | "invalid" | "signIn";
type Listed = { state: State; threads: ThreadSummary[] };

async function fetchMine(): Promise<Listed> {
  try {
    const res = await fetch("/api/mentor/threads", { cache: "no-store" });
    if (res.status === 401) return { state: "signedOut", threads: [] };
    if (res.status === 403) return { state: "notStudent", threads: [] };
    if (!res.ok) return { state: "offline", threads: [] };
    const reply = (await res.json()) as { threads?: ThreadSummary[] };
    return { state: "ready", threads: reply.threads ?? [] };
  } catch {
    return { state: "offline", threads: [] };
  }
}

const report = (s: SafetyResult): SafetyReport => ({
  status: s.status,
  issues: s.issues.map(({ rule, level, componentIds, values }) => ({
    rule,
    level,
    componentIds,
    values,
  })),
});

/**
 * The lab's "Ask a mentor" card (M7). A signed-in student sends a question with the project (circuit,
 * code, plan, what the AI said; never their name) and reads the answer here.
 */
export function AskMentor({
  request,
  safety,
  fallbackIdea,
}: {
  /** The AI or the safety check handed the student here, and why. */
  request: { reason: AskReason; at: number } | null;
  safety: SafetyResult;
  /** The project's title, when no AI idea started this lab. */
  fallbackIdea: string;
}) {
  const t = useTranslations("workspace.mentor");
  const [listed, setListed] = useState<Listed>({ state: "loading", threads: [] });
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<AskReason>("requested");
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [sent, setSent] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const cardRef = useRef<HTMLElement>(null);

  const refresh = useCallback(async () => setListed(await fetchMine()), []);

  useEffect(() => {
    let live = true;
    void fetchMine().then((l) => live && setListed(l));
    return () => {
      live = false;
    };
  }, []);

  // A hand-off from the AI or the safety check opens the form with the reason.
  const [handled, setHandled] = useState<number | null>(null);
  if (request && request.at !== handled) {
    setHandled(request.at);
    setReason(request.reason);
    setAsking(true);
    setOpenId(null);
    setSent(false);
  }
  useEffect(() => {
    if (request) cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [request]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (question.trim().length < MENTOR_LIMITS.questionMin) return setProblem("invalid");
    const run = useAgentRun.getState();
    const lab = useWorkspace.getState();
    const lastTest = [...run.items].reverse().find((i) => i.kind === "test");
    const project = {
      idea: (run.idea || fallbackIdea).slice(0, 300),
      plan: run.plan,
      netlist: lab.netlist,
      code: lab.code,
      aiLines: run.items
        .flatMap((i) => (i.kind === "say" || i.kind === "lab" ? [i.text.slice(0, 400)] : []))
        .slice(-MENTOR_LIMITS.aiLines),
      testsPassed: lastTest?.kind === "test" ? lastTest.passed : null,
      safety: report(safety),
    };
    setSending(true);
    setProblem(null);
    try {
      const res = await fetch("/api/mentor/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason, question, project }),
      });
      const reply = (await res.json()) as { ok: boolean; id?: string; reason?: string };
      if (reply.ok && reply.id) {
        setQuestion("");
        setAsking(false);
        setSent(true);
        setOpenId(reply.id);
        await refresh();
      } else {
        setProblem(
          reply.reason === "tooMany" ? "tooMany" : reply.reason === "signIn" ? "signIn" : "invalid",
        );
      }
    } catch {
      setProblem("offline");
    }
    setSending(false);
  }

  return (
    <section
      ref={cardRef}
      aria-labelledby="ws-mentor-title"
      className="flex scroll-mt-4 flex-col gap-3 rounded-input border border-ws-line bg-ws-panel p-3 text-ws-text lg:mt-auto"
      data-testid="ask-mentor"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="ws-mentor-title" className="flex items-center gap-2 text-base font-semibold">
          <MessageCircleQuestion className="size-5 text-lime" aria-hidden="true" />
          {t("title")}
        </h2>
        {listed.state === "signedOut" && (
          <Link
            href="/sign-in"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-button border border-ws-line px-4 text-sm font-semibold hover:bg-ws-panel-2"
          >
            <LogIn className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            {t("signInLink")}
          </Link>
        )}
      </div>

      {listed.state === "signedOut" && <p className="text-xs text-ws-muted">{t("signIn")}</p>}
      {listed.state === "notStudent" && <p className="text-sm text-ws-muted">{t("notStudent")}</p>}
      {listed.state === "offline" && <p className="text-sm text-ws-muted">{t("error.offline")}</p>}

      {listed.state === "ready" && openId && (
        <MentorThread id={openId} tone="lab" onBack={() => setOpenId(null)} />
      )}

      {listed.state === "ready" && !openId && (
        <>
          <p className="text-sm text-ws-muted">{t("intro")}</p>
          {sent && (
            <p
              role="status"
              className="rounded-input bg-lime px-3 py-2 text-sm font-semibold text-ink"
            >
              {t("sent")}
            </p>
          )}

          {asking ? (
            <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
              {reason !== "requested" && (
                <p className="rounded-input bg-ws-panel-2 px-3 py-2 text-sm">
                  {t(`why.${reason}`)}
                </p>
              )}
              <label htmlFor="ws-mentor-question" className="text-sm font-semibold">
                {t("questionLabel")}
              </label>
              <p id="ws-mentor-hint" className="text-xs text-ws-muted">
                {t("questionHint")}
              </p>
              <textarea
                id="ws-mentor-question"
                aria-describedby="ws-mentor-hint"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={MENTOR_LIMITS.questionMax}
                rows={4}
                dir="auto"
                placeholder={t("placeholder")}
                className="w-full rounded-input border border-ws-line bg-ws-panel-2 px-3 py-2 text-base text-ws-text placeholder:text-ws-muted"
              />
              <button
                type="submit"
                disabled={sending}
                className="inline-flex min-h-11 items-center gap-2 self-start rounded-button bg-lime px-4 text-sm font-semibold text-ink hover:bg-lime/85 disabled:opacity-50"
              >
                <Send className="size-4 rtl:-scale-x-100" aria-hidden="true" />
                {sending ? t("sending") : t("send")}
              </button>
              {problem && (
                <p role="alert" className="rounded-input bg-warn-bg px-3 py-2 text-sm text-warn-fg">
                  {t(`error.${problem}`)}
                </p>
              )}
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAsking(true);
                setSent(false);
              }}
              className="inline-flex min-h-11 items-center gap-2 self-start rounded-button border border-ws-line px-4 text-sm font-semibold hover:bg-ws-panel-2"
            >
              {t("ask")}
            </button>
          )}

          <h3 className="mt-1 text-sm font-semibold">{t("yourQuestions")}</h3>
          {listed.threads.length === 0 ? (
            <p className="text-sm text-ws-muted">{t("none")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {listed.threads.map((th) => (
                <li key={th.id}>
                  <ThreadLink thread={th} onOpen={() => setOpenId(th.id)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
