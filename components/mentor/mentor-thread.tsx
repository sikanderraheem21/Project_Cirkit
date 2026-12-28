"use client";

import { ArrowLeft, CircleCheck, Loader2, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MENTOR_LIMITS } from "@/lib/mentor/limits";
import { postMentor, type MentorProblem } from "@/lib/mentor/client";
import type { ThreadView } from "@/lib/mentor/view";
import { MentorMessage } from "./mentor-message";
import { ProjectContext } from "./project-context";
import { RateAi } from "./rate-ai";
import { TONE, type Tone } from "./tone";

/** How often an open thread looks for new messages (no sockets: plain requests, Vercel-friendly). */
const POLL_MS = 20_000;

type Loaded = { thread: ThreadView } | { problem: MentorProblem };

async function fetchThread(id: string): Promise<Loaded> {
  try {
    const res = await fetch(`/api/mentor/threads/${id}`, { cache: "no-store" });
    const reply = (await res.json()) as { ok: boolean; thread?: ThreadView; reason?: string };
    if (reply.ok && reply.thread) return { thread: reply.thread };
    if (reply.reason === "signIn") return { problem: "signIn" };
    return { problem: res.status === 404 ? "notFound" : "offline" };
  } catch {
    return { problem: "offline" };
  }
}

/** One mentor thread: messages, a reply box, "This solved it", Report, and (mentors) the AI check. */
export function MentorThread({
  id,
  tone,
  onBack,
  partNames = {},
}: {
  id: string;
  tone: Tone;
  onBack?: () => void;
  /** Part names for the project view (mentors and admins see the project). */
  partNames?: Record<string, string>;
}) {
  const t = useTranslations("mentorThread");
  const c = TONE[tone];
  const [thread, setThread] = useState<ThreadView | null>(null);
  const [problem, setProblem] = useState<MentorProblem | null>(null);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");

  const apply = useCallback((result: Loaded) => {
    if ("thread" in result) setThread(result.thread);
    else setProblem(result.problem);
  }, []);
  const load = useCallback(async () => apply(await fetchThread(id)), [apply, id]);

  useEffect(() => {
    let live = true;
    const tick = () =>
      fetchThread(id).then((result) => {
        if (live) apply(result);
      });
    void tick();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void tick();
    }, POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [apply, id]);

  async function reply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim()) return setProblem("invalid");
    setSending(true);
    const next = await postMentor(`/api/mentor/threads/${id}/messages`, { body: text });
    setSending(false);
    setProblem(next);
    if (!next) {
      setText("");
      await load();
    }
  }

  async function resolve() {
    const next = await postMentor(`/api/mentor/threads/${id}/resolve`, {});
    setProblem(next);
    if (!next) await load();
  }

  return (
    <div className={`flex flex-col gap-3 ${c.text}`} data-testid="mentor-thread">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold ${c.muted} hover:underline`}
        >
          <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          {t("back")}
        </button>
      )}

      {!thread && !problem && (
        <p className={`flex items-center gap-2 text-sm ${c.muted}`}>
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {t("loading")}
        </p>
      )}

      {thread && (
        <div
          className={
            thread.context
              ? "grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
              : ""
          }
        >
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="min-w-0 flex-1 text-base font-semibold" dir="auto">
                {thread.title}
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c.chip}`}
                data-status={thread.status}
              >
                {t(`status.${thread.status}`)}
              </span>
            </div>
            <p className={`text-xs ${c.muted}`}>{t(`reason.${thread.reason}`)}</p>

            <ol className="flex flex-col gap-2" aria-live="polite">
              {thread.messages.map((m) => (
                <MentorMessage key={m.id} message={m} tone={tone} original={thread.original} />
              ))}
            </ol>

            {thread.can.rate && (
              <RateAi threadId={thread.id} current={thread.myRating} tone={tone} />
            )}

            {thread.status === "CLOSED" ? (
              <p className={`flex items-center gap-2 text-sm font-semibold ${c.muted}`}>
                <CircleCheck className="size-4" aria-hidden="true" />
                {t("closed")}
              </p>
            ) : (
              thread.can.reply && (
                <form onSubmit={reply} className="flex flex-col gap-2" noValidate>
                  <label htmlFor={`reply-${id}`} className="text-sm font-semibold">
                    {t("replyLabel")}
                  </label>
                  <textarea
                    id={`reply-${id}`}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    maxLength={MENTOR_LIMITS.messageMax}
                    rows={3}
                    dir="auto"
                    placeholder={t("replyPlaceholder")}
                    className={`w-full rounded-input border px-3 py-2 text-base ${c.input}`}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={sending}
                      className="inline-flex min-h-11 items-center gap-2 rounded-button bg-lime px-4 text-sm font-semibold text-ink hover:bg-lime/85 disabled:opacity-50"
                    >
                      <Send className="size-4 rtl:-scale-x-100" aria-hidden="true" />
                      {sending ? t("sending") : t("send")}
                    </button>
                    {thread.can.resolve && (
                      <button
                        type="button"
                        onClick={resolve}
                        className={`inline-flex min-h-11 items-center gap-2 rounded-button border px-4 text-sm font-semibold ${
                          tone === "lab" ? "border-ws-line" : "border-ink"
                        }`}
                      >
                        <CircleCheck className="size-4" aria-hidden="true" />
                        {t("solved")}
                      </button>
                    )}
                  </div>
                </form>
              )
            )}
          </div>
          {thread.context && (
            <ProjectContext context={thread.context} partNames={partNames} tone={tone} />
          )}
        </div>
      )}

      {problem && (
        <p role="alert" className="rounded-input bg-warn-bg px-3 py-2 text-sm text-warn-fg">
          {t(`error.${problem}`)}
        </p>
      )}
    </div>
  );
}
