"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

const MIN = 3;
const MAX = 300;

/**
 * "What do you want to build?": a text box, optional example chips and one button.
 * Used on Home (light) and in the lab's AI tab (dark).
 */
export function IdeaForm({
  label,
  placeholder,
  submitLabel,
  examples = [],
  examplesLabel,
  initial = "",
  tone,
  onSubmit,
}: {
  label: string;
  placeholder: string;
  submitLabel: string;
  examples?: string[];
  examplesLabel?: string;
  initial?: string;
  tone: "light" | "dark";
  onSubmit: (idea: string) => void;
}) {
  const id = useId();
  const [idea, setIdea] = useState(initial);
  const box = useRef<HTMLTextAreaElement>(null);
  const ok = idea.trim().length >= MIN;
  const dark = tone === "dark";

  // A student on a slow phone can type before this page's scripts have run. React then leaves
  // the letters in the box but knows nothing of them: the button stays off, and the next update
  // wipes the box (react-dom 19.3.1, `initTextarea` and `updateTextarea`, read 2026-12-25). So
  // take in what is already there.
  useEffect(() => {
    const typed = box.current?.value.slice(0, MAX) ?? "";
    if (typed) setIdea(typed);
  }, []);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSubmit(idea.trim());
      }}
      className="flex flex-col gap-3"
    >
      <label htmlFor={id} className={`font-semibold ${dark ? "text-ws-text" : "text-ink"}`}>
        {label}
      </label>
      <textarea
        ref={box}
        id={id}
        value={idea}
        onChange={(e) => setIdea(e.target.value.slice(0, MAX))}
        onKeyDown={(e) => {
          // Enter sends, Shift+Enter makes a new line.
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (ok) onSubmit(idea.trim());
          }
        }}
        placeholder={placeholder}
        rows={2}
        maxLength={MAX}
        dir="auto"
        className={`min-h-20 w-full resize-y rounded-input border px-3 py-2 text-base ${
          dark
            ? "border-ws-line bg-ws-panel-2 text-ws-text placeholder:text-ws-muted"
            : "border-border-input bg-surface text-ink placeholder:text-muted"
        }`}
      />
      {examples.length > 0 && (
        <div className="flex flex-col gap-2">
          {examplesLabel && (
            <p className={`text-sm ${dark ? "text-ws-muted" : "text-muted"}`}>{examplesLabel}</p>
          )}
          <ul className="flex flex-wrap gap-2">
            {examples.map((example) => (
              <li key={example}>
                <button
                  type="button"
                  onClick={() => setIdea(example)}
                  className={`min-h-11 rounded-full border px-3 text-start text-sm ${
                    dark
                      ? "border-ws-line text-ws-text hover:bg-ws-panel-2"
                      : "border-line bg-surface text-ink hover:bg-paper"
                  }`}
                >
                  {example}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button
        type="submit"
        disabled={!ok}
        className="inline-flex min-h-12 items-center justify-center gap-2 self-start rounded-button bg-lime px-5 text-base font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitLabel}
        <ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden="true" strokeWidth={2.5} />
      </button>
    </form>
  );
}
