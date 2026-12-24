// Colours for the mentor thread: dark inside the lab, light on normal pages.

export type Tone = "lab" | "page";
export const TONE = {
  lab: {
    text: "text-ws-text",
    muted: "text-ws-muted",
    mine: "bg-ws-line",
    theirs: "bg-ws-panel-2",
    input: "border-ws-line bg-ws-panel-2 text-ws-text placeholder:text-ws-muted",
    chip: "bg-ws-panel-2 text-ws-text",
  },
  page: {
    text: "text-ink",
    muted: "text-muted",
    mine: "bg-lime-tint",
    theirs: "border border-line bg-surface",
    input: "border-border-input bg-surface text-ink placeholder:text-muted/80",
    chip: "bg-paper text-ink",
  },
} as const;
