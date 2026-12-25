"use client";

import { Cable } from "lucide-react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { FLIGHT_TEST_S, RING_TEST, type ArenaResult } from "@/lib/arena/builds";
import type { Machine } from "@/lib/arena/machines";
import { SUMO_RIVALS } from "@/lib/arena/programs";
import { useArena, type ArenaProblem } from "@/lib/arena/store";
import { droneWiring, sumoWiring } from "@/lib/arena/wiring";
import { useWorkspace } from "@/lib/workspace/store";
import { ArenaHud } from "./arena-hud";
import { FlyControls } from "./fly-controls";
import { useArenaRun } from "./use-arena-run";

// three.js is big: the ring's picture loads after this panel does.
const ArenaView = dynamic(() => import("./arena-view").then((m) => m.ArenaView), {
  ssr: false,
  loading: ViewLoading,
});

function ViewLoading() {
  const t = useTranslations("arena.view3d");
  return (
    <p role="status" className="min-h-96 flex-1 p-4 text-sm text-ws-muted">
      {t("loading")}
    </p>
  );
}

/** How a round or a flight in the lab ended: its last picture, why it could not run, or stopped. */
export type RingResult = ArenaResult | ArenaProblem | { kind: "stopped" };
/**
 * One round or flight to play. A new `id` plays again. `test` is the AI's short test (one round,
 * or a few seconds in the air); without it, it is a full match or a free flight.
 */
export type RingRequest = { id: number; machine: Machine; test: boolean };

/**
 * The arena inside the lab: the sumo ring, or the air for a drone. It takes the machine as it
 * stands on the bench: the program in the editor, and the wiring read from the circuit
 * (lib/arena/wiring.ts). So a wire in the wrong place shows here as a machine that does the
 * wrong thing, which is the point of testing.
 * Loaded with next/dynamic by the lab: the arena's code stays out of first-load JavaScript.
 */
export function LabRing({
  request,
  onResult,
  onClose,
}: {
  request: RingRequest;
  onResult: (result: RingResult) => void;
  onClose: () => void;
}) {
  const t = useTranslations("arena");
  const { machine, test } = request;
  const { run, stop, setSticks, setWind, gust } = useArenaRun(
    machine,
    machine === "sumo" ? SUMO_RIVALS.bulldozer : null,
  );
  const problem = useArena((s) => s.problem);
  const [follow, setFollow] = useState(true);
  const report = useRef(onResult);
  useEffect(() => {
    report.current = onResult;
  }, [onResult]);

  useEffect(() => {
    let live = true;
    let unsubscribe = () => {};
    const finish = (result: RingResult) => {
      if (!live) return;
      live = false;
      unsubscribe();
      report.current(result);
    };
    const { netlist, code } = useWorkspace.getState();
    useArena.getState().reset(machine, code);
    const custom =
      machine === "sumo"
        ? { wiring: sumoWiring(netlist), rules: test ? RING_TEST : undefined }
        : { drone: droneWiring(netlist), limitS: test ? FLIGHT_TEST_S : undefined };
    void run(custom).then((began) => {
      if (!live) return;
      if (!began) return finish(useArena.getState().problem ?? { kind: "offline" });
      unsubscribe = useArena.subscribe((s) => {
        const w = s.world;
        if (s.problem) finish(s.problem);
        else if (w && (w.machine === "sumo" ? w.phase === "over" : w.over)) finish(w);
        else if (s.status === "idle") finish({ kind: "stopped" });
      });
    });
    return () => {
      // A new round, or the ring closing, ends this one. Nobody is waiting for it any more.
      live = false;
      unsubscribe();
      stop();
    };
  }, [request, machine, test, run, stop]);

  return (
    <section
      aria-label={t(`lab.${machine}.title`)}
      data-testid="lab-ring"
      className="flex min-h-0 flex-1 flex-col gap-2"
    >
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ws-muted">{t(`lab.${machine}.${test ? "test" : "free"}`)}</p>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm text-ws-muted hover:text-ws-text"
        >
          <Cable className="size-4" aria-hidden="true" />
          {t("lab.back")}
        </button>
      </div>
      {problem && (
        <p role="alert" className="rounded-input bg-warn-bg px-3 py-2 text-sm text-warn-fg">
          {problem.kind === "crash"
            ? t("problems.crash", { message: problem.message })
            : t(`problems.${problem.kind}`)}
        </p>
      )}
      <ArenaView machine={machine} follow={machine === "drone" && follow}>
        <ArenaHud machine={machine} rival={t("rival.bulldozer")} />
      </ArenaView>
      {/* A free flight is flown by hand: the sticks are the two joysticks on the bench. */}
      {machine === "drone" && !test && (
        <FlyControls
          onSticks={setSticks}
          onWind={setWind}
          onGust={gust}
          follow={follow}
          onFollow={setFollow}
        />
      )}
    </section>
  );
}
