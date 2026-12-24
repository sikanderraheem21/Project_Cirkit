"use client";

// CodeMirror 6 editor for Arduino sketches. Loaded with next/dynamic (see components/workspace),
// so its ~100 KB only arrives after the workspace has opened.
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { cpp } from "@codemirror/lang-cpp";
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import { lintGutter, setDiagnostics, type Diagnostic } from "@codemirror/lint";
import { EditorSelection, EditorState } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { useEffect, useRef } from "react";
import { arduinoCompletions, arduinoHighlight } from "./arduino";

export type EditorDiagnostic = {
  line: number | null;
  column: number | null;
  severity: "error" | "warning";
  /** Already translated, ready to show. */
  message: string;
};

const highlight = HighlightStyle.define([
  {
    tag: [tags.keyword, tags.controlKeyword, tags.typeName, tags.modifier],
    color: "var(--color-code-keyword)",
  },
  { tag: [tags.number, tags.bool, tags.string], color: "var(--color-code-number)" },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment],
    color: "var(--color-code-comment)",
    fontStyle: "italic",
  },
  { tag: [tags.processingInstruction, tags.macroName], color: "var(--color-code-keyword)" },
  { tag: tags.function(tags.variableName), color: "var(--color-code-function)" },
]);

const theme = EditorView.theme(
  {
    "&": {
      height: "100%",
      fontSize: "14px",
      backgroundColor: "var(--color-ws-bg)",
      color: "var(--color-ws-text)",
    },
    ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.6" },
    ".cm-content": { caretColor: "var(--color-lime)", padding: "8px 0" },
    "&.cm-focused .cm-cursor": { borderLeftColor: "var(--color-lime)" },
    "&.cm-focused": { outline: "2px solid var(--color-focus)", outlineOffset: "-2px" },
    ".cm-gutters": {
      backgroundColor: "var(--color-ws-bg)",
      color: "var(--color-ws-muted)",
      border: "none",
    },
    ".cm-activeLine": { backgroundColor: "rgb(255 255 255 / 0.04)" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--color-ws-text)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: "rgb(90 169 255 / 0.3)",
    },
    ".cm-arduino-fn": { color: "var(--color-code-function)" },
    ".cm-arduino-const": { color: "var(--color-code-number)" },
    ".cm-tooltip": {
      backgroundColor: "var(--color-ws-panel-2)",
      color: "var(--color-ws-text)",
      border: "1px solid var(--color-ws-line)",
      borderRadius: "8px",
      fontFamily: "var(--font-sans)",
      maxWidth: "min(360px, 90vw)",
    },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
      backgroundColor: "var(--color-ws-line)",
      color: "var(--color-ws-text)",
    },
    ".cm-diagnostic": { whiteSpace: "pre-line", padding: "6px 10px" },
    ".cm-lintRange-error": {
      backgroundImage: "none",
      textDecoration: "underline wavy var(--color-led-on)",
      textUnderlineOffset: "3px",
    },
  },
  { dark: true },
);

/** Lines (1-based) a request asks the editor to select and scroll to. `key` repeats a request. */
export type RevealRequest = { from: number; to: number; key: number };
export type LineSelection = { from: number; to: number } | null;

/** The lines the main selection covers, or null for a plain cursor. */
function selectedLines(state: EditorState): LineSelection {
  const { from, to, empty } = state.selection.main;
  if (empty) return null;
  const first = state.doc.lineAt(from);
  let last = state.doc.lineAt(to);
  // A drag that ends at the start of a line does not include that line.
  if (to === last.from && last.number > first.number) last = state.doc.line(last.number - 1);
  return { from: first.number, to: last.number };
}

function toCm(view: EditorView, diagnostics: EditorDiagnostic[]): Diagnostic[] {
  const doc = view.state.doc;
  return diagnostics
    .filter((d) => d.line !== null)
    .map((d) => {
      const line = doc.line(Math.min(Math.max(1, d.line!), doc.lines));
      const indent = line.text.length - line.text.trimStart().length;
      const from = d.column ? Math.min(line.from + d.column - 1, line.to) : line.from + indent;
      return { from, to: Math.max(from + 1, line.to), severity: d.severity, message: d.message };
    })
    .filter((d) => d.to <= doc.length);
}

export function CodeEditor({
  value,
  onChange,
  diagnostics,
  label,
  onRun,
  onSelectionChange,
  reveal,
}: {
  value: string;
  onChange: (code: string) => void;
  diagnostics: EditorDiagnostic[];
  label: string;
  /** Ctrl/Cmd+Enter. */
  onRun?: () => void;
  /** The selected lines, for "Explain lines 3-5". */
  onSelectionChange?: (lines: LineSelection) => void;
  /** Select these lines and scroll them into view ("Show in code"). */
  reveal?: RevealRequest | null;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // Latest callbacks without rebuilding the editor.
  const handlers = useRef({ onChange, onRun, onSelectionChange });
  useEffect(() => {
    handlers.current = { onChange, onRun, onSelectionChange };
  }, [onChange, onRun, onSelectionChange]);

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          // Wrap long lines: the code panel is narrow, and phones are narrower still.
          EditorView.lineWrapping,
          highlightActiveLineGutter(),
          highlightActiveLine(),
          drawSelection(),
          history(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          cpp(),
          syntaxHighlighting(highlight),
          arduinoHighlight,
          autocompletion({ override: [arduinoCompletions], icons: false }),
          lintGutter(),
          keymap.of([
            // Ctrl+Enter everywhere (Windows, Android, ChromeOS), and Cmd+Enter on a Mac.
            ...["Ctrl-Enter", "Mod-Enter"].map((key) => ({
              key,
              run: () => {
                handlers.current.onRun?.();
                return true;
              },
            })),
            ...closeBracketsKeymap,
            ...completionKeymap,
            ...defaultKeymap,
            ...historyKeymap,
            // Tab indents; Escape then Tab leaves the editor (CodeMirror's keyboard-trap escape).
            indentWithTab,
          ]),
          EditorView.contentAttributes.of({
            "aria-label": label,
            spellcheck: "false",
            autocapitalize: "off",
          }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) handlers.current.onChange(u.state.doc.toString());
            if (u.docChanged || u.selectionSet) {
              handlers.current.onSelectionChange?.(selectedLines(u.state));
            }
          }),
          theme,
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // The editor is created once; later value changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [label]);

  // Outside changes (Reset to project code) replace the document.
  useEffect(() => {
    const v = view.current;
    if (!v || v.state.doc.toString() === value) return;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);

  useEffect(() => {
    const v = view.current;
    if (v) v.dispatch(setDiagnostics(v.state, toCm(v, diagnostics)));
  }, [diagnostics]);

  useEffect(() => {
    const v = view.current;
    if (!v || !reveal) return;
    const doc = v.state.doc;
    const first = doc.line(Math.min(Math.max(1, reveal.from), doc.lines));
    const last = doc.line(Math.min(Math.max(reveal.from, reveal.to), doc.lines));
    v.dispatch({
      selection: EditorSelection.range(first.from, last.to),
      effects: EditorView.scrollIntoView(first.from, { y: "center" }),
    });
    v.focus();
  }, [reveal]);

  return (
    <div
      ref={host}
      dir="ltr"
      className="h-full min-h-0 overflow-hidden"
      data-testid="code-editor"
    />
  );
}
