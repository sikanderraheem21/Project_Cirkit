"use client";

import { Check, CloudUpload, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import type { Netlist } from "@/lib/netlist/schema";
import { saveNew, saveOver } from "@/lib/saved/client";
import { MAX_PROJECTS, TITLE_MAX, type SaveProblem } from "@/lib/saved/limits";
import { useWorkspace } from "@/lib/workspace/store";

/** A saved project saves itself this long after the last change. */
const AUTOSAVE_MS = 1500;

type State = "idle" | "saving" | "saved" | SaveProblem;

/**
 * "Save": keeps the circuit and the code with the student's account, so it opens again on any
 * device (My projects, on the projects page). The first press asks for a name and needs an
 * account; after that the project saves itself after each change.
 */
export function SaveProject({
  saved,
  base,
  title,
}: {
  /** The saved project's id, once it has one. */
  saved: string | undefined;
  /** The lab this project started in. */
  base: string;
  title: string;
}) {
  const t = useTranslations("saved");
  const router = useRouter();
  const netlist = useWorkspace((s) => s.netlist);
  const code = useWorkspace((s) => s.code);
  const [state, setState] = useState<State>("idle");
  /** What the server holds: the circuit and code as opened, then as last saved. */
  const kept = useRef<{ netlist: Netlist; code: string } | null>(null);

  const saveNow = useCallback(
    async (keepalive = false) => {
      if (!saved) return;
      const now = useWorkspace.getState();
      const sent = { netlist: now.netlist, code: now.code };
      setState("saving");
      const problem = await saveOver(saved, { title, base, ...sent }, keepalive);
      if (!problem) kept.current = sent;
      setState(problem ?? "saved");
    },
    [saved, title, base],
  );

  // A saved project saves itself, a moment after the last change.
  useEffect(() => {
    if (!saved) return;
    if (!kept.current) {
      kept.current = { netlist, code };
      return;
    }
    if (kept.current.netlist === netlist && kept.current.code === code) return;
    const id = setTimeout(() => void saveNow(), AUTOSAVE_MS);
    return () => clearTimeout(id);
  }, [saved, netlist, code, saveNow]);

  // Leaving before the timer: save what is there. `keepalive` lets the request finish after the
  // page is gone, for a body up to 64 KiB (MDN, RequestInit keepalive, read 2026-12-29); a
  // bigger project is refused by the browser and keeps its last saved state.
  useEffect(() => {
    if (!saved) return;
    const leave = () => {
      const now = useWorkspace.getState();
      const dirty =
        kept.current && (kept.current.netlist !== now.netlist || kept.current.code !== now.code);
      if (document.visibilityState === "hidden" && dirty) void saveNow(true);
    };
    document.addEventListener("visibilitychange", leave);
    return () => document.removeEventListener("visibilitychange", leave);
  }, [saved, saveNow]);

  async function press() {
    if (saved) return saveNow();
    const typed = window.prompt(t("namePrompt"), title);
    if (typed === null) return;
    setState("saving");
    const reply = await saveNew({
      title: typed.trim().slice(0, TITLE_MAX) || title,
      base,
      netlist,
      code,
    });
    if (typeof reply === "string") return setState(reply);
    router.replace(`/workspace/saved/${reply.id}`);
  }

  const problem = state === "signIn" || state === "full" || state === "offline" ? state : null;
  const Icon = state === "saving" ? Loader2 : state === "saved" ? Check : CloudUpload;
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        data-testid="save-project"
        disabled={state === "saving"}
        onClick={() => void press()}
        className="inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm font-semibold text-ws-text hover:text-lime lg:rounded-full lg:pe-3"
      >
        <Icon
          className={`size-4 ${state === "saving" ? "animate-spin motion-reduce:animate-none" : ""}`}
          aria-hidden="true"
        />
        <span aria-live="polite">
          {t(state === "saving" ? "saving" : state === "saved" ? "savedNow" : "save")}
        </span>
      </button>
      {problem && (
        <span
          role="alert"
          data-testid="save-problem"
          className="absolute start-0 top-full z-30 mt-1 flex w-64 flex-col gap-2 rounded-card border border-ws-line bg-ws-panel p-3 text-sm text-ws-text"
        >
          {t(`problem.${problem}`, { max: MAX_PROJECTS })}
          {problem === "signIn" && (
            // A new tab, so the circuit on this page is still here to save after signing in.
            <Link href="/sign-in" target="_blank" className="font-semibold text-lime underline">
              {t("signInLink")}
            </Link>
          )}
        </span>
      )}
    </span>
  );
}
