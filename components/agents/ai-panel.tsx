"use client";

import {
  CircleAlert,
  CircleCheck,
  Info,
  MessageCircleQuestion,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Undo2,
  Wrench,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceControl } from "@/components/voice/voice-control";
import { useRouter } from "@/i18n/navigation";
import type { PlanTest } from "@/lib/agents/run-schema";
import { useAgentRun, type RingOutcome, type RunItem } from "@/lib/agents/run-store";
import { CHOICE_OPTIONS } from "@/lib/agents/choices";
import type { PinTypeOf } from "@/lib/netlist/edit";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";
import { GuideSteps } from "./guide-steps";
import { IdeaForm } from "./idea-form";
import { PaceMeter } from "./pace-meter";
import { PlanCard } from "./plan-card";
import { TestResults } from "./test-results";

/** How many timeline lines stay open; older ones fold away so the current step stays clear. */
const SHOWN = 3;
/** Notes that celebrate a finished, passing project. */
const SUCCESS = new Set(["youFixed", "youBuilt", "aiFixed", "allPassed"]);
/** Errors a second try can fix. The others need a new idea. */
const RETRYABLE = new Set(["offline", "busy", "badReply", "compile"]);

/**
 * The lab's AI tab: the idea, the plan card, a short timeline of what the AI did and why,
 * and one clear next step (a choice with a recommended option, or "Test again").
 */
export function AiPanel({
  voiceSlot,
  slug,
  title,
  canImprove,
  canBuildHere,
  parts,
  typeOf,
  about,
  coach,
  onStartHere,
  onRun,
  onStop,
  onShowCircuit,
  onRingTest,
  onAskMentor,
}: {
  /** Where the voice bar is shown: at the bottom of the lab, outside this tab. */
  voiceSlot: HTMLElement | null;
  /** This lab's project, so the AI's timeline shows only where it happened. */
  slug: string;
  /** The project's name, to tell the AI what it is looking at. */
  title: string;
  /** The student can ask the AI about this circuit or have it changed (not on the first-circuit bench: no Uno). */
  canImprove: boolean;
  /** Only a new project is built in place; elsewhere the idea opens a new project. */
  canBuildHere: boolean;
  parts: Map<string, WorkspacePart>;
  /** A pin's type, so a wire added by voice gets its usual colour. */
  typeOf: PinTypeOf;
  /** What this ready-made project is and does, for "explain this" said aloud. */
  about?: string;
  /** The first-circuit bench's line (what the circuit is doing and why), for the voice. */
  coach?: string;
  /** Starts the simulation ("run", said aloud). */
  onRun: () => void;
  /** Clears the lab for a fresh build. Returns false if the student said no. */
  onStartHere: () => boolean;
  /** Stops a running simulation before the AI changes the lab. */
  onStop: () => void;
  onShowCircuit: () => void;
  /** Tests a robot in the lab's ring (a ring build's test stage). */
  onRingTest: (tests: PlanTest[]) => Promise<RingOutcome>;
  /** After 3 failed fixes: hand the student to a mentor (M7). */
  onAskMentor: () => void;
}) {
  const t = useTranslations("workspace.ai");
  const locale = useLocale() === "ur" ? "ur" : "en";
  const router = useRouter();
  const run = useAgentRun();
  const netlist = useWorkspace((s) => s.netlist);
  const [showEarlier, setShowEarlier] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  // The store reaches the lab through these: sensors the AI adds start at their usual value.
  useEffect(() => {
    useAgentRun.getState().connect({
      sensorInitial: (part) => parts.get(part)?.slider?.initial,
      beforeChange: onStop,
      ringTest: onRingTest,
    });
  }, [parts, onStop, onRingTest]);

  // An idea arrives as ?idea=…. From the plan page (components/agents/plan-flow.tsx) its plan is
  // already in the store and &how= says how to build it, so nothing is asked twice; otherwise
  // plan it here. Leaving the new project ends the run. (Next keeps the page we came from
  // mounted but hidden, so only this panel owns it.)
  const how = useRef<string | null>(null);
  useEffect(() => {
    if (!canBuildHere) return;
    const query = new URLSearchParams(window.location.search);
    const idea = query.get("idea")?.trim().slice(0, 300);
    const chosen = query.get("how");
    how.current = chosen === "build" || chosen === "guide" ? chosen : null;
    // A change the student asked for on the plan page comes along, in case the plan is made again.
    const change = query.get("change")?.trim().slice(0, 300);
    // A question asked in another project is not this lab's run: start clean.
    if (useAgentRun.getState().where !== null && useAgentRun.getState().where !== slug) {
      useAgentRun.getState().reset();
    }
    const s = useAgentRun.getState();
    const planned = s.idea === idea && s.plan !== null && s.choice?.id === "approvePlan";
    if (idea && idea.length >= 3 && !planned) s.start(idea, locale, change);
    return () => useAgentRun.getState().reset();
  }, [canBuildHere, locale, slug]);
  // The student already chose on the plan page: answer the plan's question for them, once.
  // Reads the store as it is now: in development React runs effects twice, and the second time
  // the question this render saw is already gone.
  useEffect(() => {
    const s = useAgentRun.getState();
    if (s.choice?.id !== "approvePlan" || !how.current) return;
    const chosen = how.current;
    how.current = null;
    s.choose(chosen);
  }, [run.choice]);

  // Keep the newest step in view as the AI works.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [run.items.length, run.choice, run.running]);

  const nameOf = (id: string) => {
    const c = netlist.components.find((k) => k.id === id);
    return c ? parts.get(c.part)?.name : undefined;
  };

  /** A new idea, typed or spoken. Answers false if the student kept the circuit that is here. */
  const startIdea = useCallback(
    (idea: string) => {
      if (!canBuildHere) {
        router.push(`/workspace/new?idea=${encodeURIComponent(idea)}`);
        return true;
      }
      if (!onStartHere()) return false;
      useAgentRun.getState().start(idea, locale);
      return true;
    },
    [canBuildHere, onStartHere, router, locale],
  );
  /** A question or a change for the circuit that is here, typed or spoken. False: not now. */
  const askAi = useCallback(
    (text: string) => {
      if (useAgentRun.getState().running) return false;
      onStop();
      useAgentRun.getState().improve(text, locale, slug, title);
      return true;
    },
    [onStop, locale, slug, title],
  );
  // Second in both layouts below, so it keeps its state when a run starts.
  const voice = (
    <VoiceControl
      key="voice"
      slot={voiceSlot}
      parts={parts}
      typeOf={typeOf}
      about={about}
      coach={coach}
      onRun={onRun}
      onStop={onStop}
      onIdea={startIdea}
      onAsk={canImprove ? askAi : undefined}
      onShowCircuit={onShowCircuit}
    />
  );

  // What the AI did and said, the trouble it ran into, and the way back. Shown under a build in
  // the new project, and under a request about the circuit in any other.
  const mine = run.where === slug;
  const hidden = showEarlier ? 0 : Math.max(0, run.items.length - SHOWN);
  const shown = run.items.slice(hidden);
  const idle = run.running === null;
  const feed = (
    <>
      <div aria-live="polite" className="flex flex-col gap-2" data-testid="ai-timeline">
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setShowEarlier(true)}
            className="min-h-11 self-start rounded-input px-1 text-sm text-ws-muted underline-offset-2 hover:text-ws-text hover:underline"
          >
            {t("earlier", { count: hidden })}
          </button>
        )}
        {showEarlier && run.items.length > SHOWN && (
          <button
            type="button"
            onClick={() => setShowEarlier(false)}
            className="min-h-11 self-start rounded-input px-1 text-sm text-ws-muted underline-offset-2 hover:text-ws-text hover:underline"
          >
            {t("hideEarlier")}
          </button>
        )}
        <ol className="flex flex-col gap-2">
          {shown.map((item) => (
            <li key={item.id}>
              <TimelineItem item={item} nameOf={nameOf} onAskMentor={onAskMentor} />
            </li>
          ))}
        </ol>

        {run.running && (
          <p className="flex items-center gap-2 text-sm text-ws-muted" data-testid="ai-working">
            <LoaderCircle
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            {t(`stage.${run.running}`)}
          </p>
        )}
      </div>

      {run.error && (
        <div role="alert" className="rounded-input bg-warn-bg px-3 py-2 text-sm text-warn-fg">
          <p>
            {t(
              run.error.stage === "improve" && run.error.reason === "demoOnly"
                ? "error.demoAsk"
                : `error.${run.error.reason}`,
            )}
          </p>
          {/* A request about this circuit that failed is simply asked again; nothing is reset. */}
          {(RETRYABLE.has(run.error.reason) || run.error.stage !== "improve") && (
            <button
              type="button"
              onClick={RETRYABLE.has(run.error.reason) ? run.retry : run.reset}
              className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-button border border-warn-fg px-4 font-semibold"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              {RETRYABLE.has(run.error.reason) ? t("retry") : t("startOver")}
            </button>
          )}
        </div>
      )}
    </>
  );
  const undoRow = idle && (run.snapshots.length > 0 || run.items.some((i) => i.kind === "lab")) && (
    <div className="flex flex-wrap gap-2">
      {/* Guide me: the student's own wiring came after the AI's change, so Undo would erase it. */}
      {run.snapshots.length > 0 && run.mode === "build" && (
        <button
          type="button"
          onClick={run.undo}
          className="inline-flex min-h-11 items-center gap-2 rounded-button border border-ws-line px-3 text-sm text-ws-text hover:border-ws-text"
        >
          <Undo2 className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          {t("undo")}
        </button>
      )}
      <button
        type="button"
        onClick={onShowCircuit}
        className="inline-flex min-h-11 items-center gap-2 rounded-button border border-ws-line px-3 text-sm text-ws-text hover:border-ws-text lg:hidden"
      >
        {t("seeCircuit")}
      </button>
    </div>
  );
  // "Make the LED blink faster", "why is my buzzer silent?": about the circuit that is here.
  // The AI is sent the circuit and the code as they are when the student asks.
  const ask = canImprove && (
    <IdeaForm
      // A new box after each request, so the last one's words are not left in it.
      key={`ask-${run.items.filter((i) => i.kind === "ask").length}`}
      tone="dark"
      label={t("askLabel")}
      placeholder={t("askPlaceholder")}
      submitLabel={t("ask")}
      onSubmit={askAi}
    />
  );

  if (!canBuildHere) {
    return (
      <section aria-labelledby="ai-title" className="flex flex-col gap-3" data-testid="ai-panel">
        <Header />
        {voice}
        {ask}
        {mine && feed}
        {mine && undoRow}
        <IdeaForm
          tone="dark"
          label={t("ideaLabel")}
          placeholder={t("ideaPlaceholder")}
          submitLabel={t("startNew")}
          onSubmit={startIdea}
        />
        <p className="text-xs text-ws-muted">{t("newProjectNote")}</p>
        <div ref={endRef} />
      </section>
    );
  }
  if (!run.idea) {
    return (
      <section aria-labelledby="ai-title" className="flex flex-col gap-3" data-testid="ai-panel">
        <Header />
        {voice}
        <IdeaForm
          tone="dark"
          label={t("ideaLabel")}
          placeholder={t("ideaPlaceholder")}
          submitLabel={t("start")}
          onSubmit={startIdea}
        />
        {/* Something is already on the board (the student built it by hand): it can be asked about. */}
        {netlist.components.length > 0 && ask}
      </section>
    );
  }

  const planOpen = run.plan !== null && run.choice?.id === "approvePlan";
  return (
    <section aria-labelledby="ai-title" className="flex flex-col gap-3" data-testid="ai-panel">
      <Header>
        <button
          type="button"
          onClick={run.reset}
          className="-me-2 inline-flex min-h-11 items-center gap-1.5 rounded-input px-2 text-sm text-ws-muted hover:text-ws-text"
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          {t("startOver")}
        </button>
      </Header>
      {voice}

      <p className="rounded-input bg-ws-panel-2 px-3 py-2 text-sm">
        <span className="block text-xs text-ws-muted">{t("yourIdea")}</span>
        <span className="text-ws-text" dir="auto">
          {run.idea}
        </span>
      </p>

      {run.plan && <PlanCard plan={run.plan} parts={parts} open={planOpen} />}

      {/* Build it for me: how fast. Guide me has no building to pace. */}
      {run.mode === "build" && !run.finished && <PaceMeter />}

      {run.hints.length > 0 && <GuideSteps key={run.hints.join("\n")} hints={run.hints} />}

      {feed}

      {/* The one next step */}
      {run.choice && idle && (
        <div
          className="rounded-input border-2 border-lime bg-ws-panel-2 p-3"
          data-testid="ai-choice"
        >
          <p className="text-sm font-semibold text-ws-text">
            {t(`choice.${run.choice.id}.question`)}
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {orderedOptions(run.choice.id, run.choice.recommended).map((option, _i, all) => {
              // One button needs no "Recommended" badge.
              const hasChoice = all.length > 1;
              const recommended = option === run.choice?.recommended;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => run.choose(option)}
                  className={
                    recommended
                      ? "inline-flex min-h-12 flex-wrap items-center justify-center gap-x-2 rounded-button bg-lime px-4 text-base font-semibold text-ink"
                      : "inline-flex min-h-11 items-center justify-center rounded-button border border-ws-text px-4 text-sm font-semibold text-ws-text"
                  }
                >
                  {t(`choice.${run.choice?.id}.${option}`)}
                  {recommended && hasChoice && (
                    <span className="rounded-full bg-ink/10 px-2 py-0.5 text-xs font-medium">
                      {t("recommended")}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {run.looking && idle && !run.choice && !run.finished && (
        <button
          type="button"
          onClick={run.testAgain}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-button bg-lime px-4 text-base font-semibold text-ink"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          {t("testAgain")}
        </button>
      )}

      {undoRow}

      {/* Once the AI is not in the middle of something, the student can ask for more. */}
      {idle && !run.choice && ask}

      <div ref={endRef} />
    </section>
  );
}

/** The tab above already says "AI helper", so the title is for screen readers only. */
function Header({ children }: { children?: React.ReactNode }) {
  const t = useTranslations("workspace.ai");
  return (
    <div className={`flex items-center gap-2 ${children ? "justify-end" : "sr-only"}`}>
      <h2
        id="ai-title"
        className={`flex items-center gap-2 font-display text-lg text-ws-text ${children ? "sr-only" : ""}`}
      >
        <Sparkles className="size-5 text-lime" aria-hidden="true" />
        {t("title")}
      </h2>
      {children}
    </div>
  );
}

function TimelineItem({
  item,
  nameOf,
  onAskMentor,
}: {
  item: RunItem;
  nameOf: (id: string) => string | undefined;
  onAskMentor: () => void;
}) {
  const t = useTranslations("workspace.ai");
  switch (item.kind) {
    case "say": {
      const Icon =
        item.tone === "good" ? CircleCheck : item.tone === "problem" ? CircleAlert : Info;
      const color =
        item.tone === "good"
          ? "text-lime"
          : item.tone === "problem"
            ? "text-led-on"
            : "text-ws-muted";
      return (
        <p className="flex gap-2 text-sm">
          <Icon className={`mt-0.5 size-4 shrink-0 ${color}`} aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-xs text-ws-muted">{t(`agent.${item.agent}`)}</span>
            <span className="text-ws-text" dir="auto">
              {item.text}
            </span>
          </span>
        </p>
      );
    }
    case "ask":
      return (
        <p className="flex gap-2 rounded-input bg-ws-panel-2 px-3 py-2 text-sm">
          <MessageCircleQuestion className="mt-0.5 size-4 shrink-0 text-lime" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-xs text-ws-muted">{t("youAsked")}</span>
            <span className="text-ws-text" dir="auto">
              {item.text}
            </span>
          </span>
        </p>
      );
    case "lab":
      return (
        <p className="flex gap-2 text-sm">
          <Wrench className="mt-0.5 size-4 shrink-0 text-wire-data" aria-hidden="true" />
          <span className="min-w-0 text-ws-text" dir="auto">
            {item.text}
          </span>
        </p>
      );
    case "test":
      return (
        <TestResults
          results={item.results}
          safety={item.safety}
          nameOf={nameOf}
          onAskMentor={onAskMentor}
        />
      );
    case "note":
      return (
        <p
          className={`flex gap-2 rounded-input px-3 py-2 text-sm ${
            SUCCESS.has(item.note) ? "bg-lime font-semibold text-ink" : "bg-ws-panel-2 text-ws-text"
          }`}
          data-testid={`ai-note-${item.note}`}
        >
          {t(`note.${item.note}`)}
          {item.note === "mentor" && (
            <button
              type="button"
              onClick={onAskMentor}
              className="ms-auto inline-flex min-h-11 shrink-0 items-center rounded-button bg-lime px-3 text-sm font-semibold text-ink"
            >
              {t("askMentor")}
            </button>
          )}
        </p>
      );
  }
}

/** The recommended option first, so it is the biggest button at the top. */
function orderedOptions(id: keyof typeof CHOICE_OPTIONS, recommended: string): string[] {
  const options: readonly string[] = CHOICE_OPTIONS[id];
  return [...options].sort((a, b) => Number(b === recommended) - Number(a === recommended));
}
