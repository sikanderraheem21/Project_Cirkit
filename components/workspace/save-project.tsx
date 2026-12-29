"use client";

import { Check, CloudUpload, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import type { Netlist } from "@/lib/netlist/schema";
import { saveNew, saveOver } from "@/lib/saved/client";
import { MAX_PROJECTS, TITLE_MAX, type SaveProblem } from "@/lib/saved/limits";
import { codeKey, storageKey } from "@/lib/workspace/device";
import { useWorkspace } from "@/lib/workspace/store";

/** A saved project saves itself this long after the last change. */
const AUTOSAVE_MS = 1500;

type State = "idle" | "saving" | "saved" | SaveProblem;
type Work = { netlist: Netlist; code: string };

/**
 * "Save": keeps the circuit and the code with the student's account, so it opens again on any
 * device (My projects, on the projects page). The first press asks for a name and needs an
 * account; after that the project saves itself after each change.
 */
export function SaveProject({
  saved,
  slug,
  base,
  title,
  opened,
  disabled = false,
}: {
  /** The saved project's id, once it has one. */
  saved: string | undefined;
  /** This lab's slug: nothing is saved while the store holds another lab's circuit. */
  slug: string;
  /** The lab this project started in. */
  base: string;
  title: string;
  /** A saved project as the server gave it: what the server holds until the first save. */
  opened: Work;
  /** While the buddy is still building: a half-built circuit is not worth keeping. */
  disabled?: boolean;
}) {
  const t = useTranslations("saved");
  const router = useRouter();
  const netlist = useWorkspace((s) => s.netlist);
  const code = useWorkspace((s) => s.code);
  const [state, setState] = useState<State>("idle");
  /** Raised when a save ends with newer work waiting, so the timer below starts again. */
  const [round, setRound] = useState(0);
  /** What the server holds: the project as opened, then as last saved. */
  const kept = useRef<Work | null>(saved ? opened : null);
  /** One save at a time, so an older one can never land on top of a newer one. */
  const flying = useRef(false);
  /** The project was removed elsewhere: stop trying to save it. */
  const gone = useRef(false);

  const dirty = () => {
    const now = useWorkspace.getState();
    return (
      now.loadedFor === slug &&
      kept.current !== null &&
      (kept.current.netlist !== now.netlist || kept.current.code !== now.code)
    );
  };

  const saveNow = useCallback(async () => {
    const now = useWorkspace.getState();
    if (!saved || gone.current || flying.current || now.loadedFor !== slug) return;
    flying.current = true;
    const sent = { netlist: now.netlist, code: now.code };
    setState("saving");
    const problem = await saveOver(saved, { title, base, ...sent });
    flying.current = false;
    if (!problem) kept.current = sent;
    if (problem === "gone") gone.current = true;
    setState(problem ?? "saved");
    setRound((n) => n + 1);
  }, [saved, slug, title, base]);

  // A saved project saves itself, a moment after the last change.
  useEffect(() => {
    if (!saved || disabled || !dirty()) return;
    const id = setTimeout(() => void saveNow(), AUTOSAVE_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `dirty` reads refs and the store
  }, [saved, disabled, netlist, code, round, saveNow]);

  // Leaving before the timer (another page, the tab closed or put away): save what is there.
  // `keepalive` lets the request finish after the page is gone, for a body up to 64 KiB (MDN,
  // RequestInit keepalive, read 2026-12-29); a bigger project is refused by the browser and
  // keeps its last saved state.
  useEffect(() => {
    if (!saved) return;
    const flush = () => {
      if (gone.current || !dirty()) return;
      const now = useWorkspace.getState();
      const sent = { netlist: now.netlist, code: now.code };
      kept.current = sent;
      void saveOver(saved, { title, base, ...sent }, true);
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      // Also when the lab itself goes away: a link inside the app does not hide the tab.
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `dirty` reads refs and the store
  }, [saved, slug, title, base]);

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
    // It lives with the account now: the copy on this device goes, so the lab it started in
    // (a blank project, a starter) opens clean next time.
    try {
      localStorage.removeItem(storageKey(slug));
      localStorage.removeItem(codeKey(slug));
    } catch {
      // Storage is blocked: there is no copy to remove.
    }
    router.replace(`/workspace/saved/${reply.id}`);
  }

  const problem = state !== "idle" && state !== "saving" && state !== "saved" ? state : null;
  const Icon = state === "saving" ? Loader2 : state === "saved" ? Check : CloudUpload;
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        data-testid="save-project"
        disabled={disabled || state === "saving"}
        onClick={() => void press()}
        className="inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm font-semibold text-ws-text hover:text-lime disabled:opacity-50 lg:rounded-full lg:pe-3"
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
          {problem === "gone" && (
            <Link href="/projects" className="font-semibold text-lime underline">
              {t("mineTitle")}
            </Link>
          )}
        </span>
      )}
    </span>
  );
}
