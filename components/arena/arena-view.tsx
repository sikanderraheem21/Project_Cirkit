"use client";

import { Maximize2, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { IconButton } from "@/components/workspace/circuit-canvas";
import type { Machine } from "@/lib/arena/machines";
import { useArena } from "@/lib/arena/store";
import { ArenaScene } from "@/lib/canvas3d/arena/scene";
import { hasWebGL, readQuality, readTheme } from "@/lib/canvas3d/theme";

/**
 * The ring or the drone in 3D. It draws what the arena worker last said the world looks like,
 * straight from the store, so React does not redraw the page sixty times a second.
 * Loaded with next/dynamic: this file is the only door to three.js on the arena pages.
 */
export function ArenaView({
  machine,
  follow,
  children,
}: {
  machine: Machine;
  /** Whether the camera keeps the drone in the middle. */
  follow: boolean;
  /** Drawn over the picture: the scoreboard and readouts. */
  children?: React.ReactNode;
}) {
  const t = useTranslations("arena.view3d");
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ArenaScene | null>(null);
  const [supported, setSupported] = useState(hasWebGL);

  useEffect(() => {
    if (!frame.current || !canvas.current) return;
    let arena: ArenaScene;
    try {
      arena = new ArenaScene(canvas.current, readTheme(canvas.current), {
        reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        quality: readQuality(),
      });
    } catch (error) {
      // Say why in the console: "no WebGL" and "our own mistake" look the same to a student.
      console.warn("The arena could not start.", error);
      queueMicrotask(() => setSupported(false));
      return;
    }
    scene.current = arena;
    arena.setMachine(machine);
    arena.setWorld(useArena.getState().world);
    const unsubscribe = useArena.subscribe((s, before) => {
      if (s.world !== before.world) arena.setWorld(s.world);
    });
    const observer = new ResizeObserver(([entry]) => {
      if (entry) arena.resize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(frame.current);
    return () => {
      observer.disconnect();
      unsubscribe();
      arena.dispose();
      scene.current = null;
    };
  }, [machine]);

  useEffect(() => {
    scene.current?.setFollow(follow);
  }, [follow]);

  const onKey = (e: KeyboardEvent) => {
    const arena = scene.current;
    if (!arena) return;
    if (e.key === "+" || e.key === "=") arena.zoomBy(0.8);
    else if (e.key === "-") arena.zoomBy(1.25);
    else if (e.key === "0" || e.key === "Home") arena.resetView();
    else return;
    e.preventDefault();
  };

  return (
    // On a phone the page scrolls, so the view needs a height of its own (as in the lab).
    <div className="relative flex min-h-96 flex-1 flex-col lg:min-h-0">
      {supported && (
        <div className="absolute end-2 bottom-2 z-10 flex gap-1">
          <IconButton label={t("zoomOut")} onClick={() => scene.current?.zoomBy(1.25)}>
            <Minus className="size-4" aria-hidden="true" />
          </IconButton>
          <IconButton label={t("fit")} onClick={() => scene.current?.resetView()}>
            <Maximize2 className="size-4" aria-hidden="true" />
          </IconButton>
          <IconButton label={t("zoomIn")} onClick={() => scene.current?.zoomBy(0.8)}>
            <Plus className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      )}
      <div
        ref={frame}
        dir="ltr"
        className="relative min-h-0 flex-1 overflow-hidden rounded-input border border-ws-line bg-ws-bg"
      >
        {supported ? (
          <canvas
            ref={canvas}
            data-arena-3d
            role="application"
            aria-label={t("label")}
            tabIndex={0}
            onKeyDown={onKey}
            className="absolute inset-0 block size-full cursor-grab touch-none outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset active:cursor-grabbing"
          />
        ) : (
          <p role="status" className="p-4 text-sm text-ws-muted">
            {t("unsupported")}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}
