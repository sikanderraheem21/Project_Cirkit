// The arena's ready-made programs: the student's steps (first try first, best last) and the
// rivals. Each is real Arduino code with a precompiled copy in fixtures/hex (pnpm hex:fixtures),
// so the arena runs without the compile service until a student changes the code.
import droneV1 from "@/data/sketches/arena-drone-v1.json";
import droneV2 from "@/data/sketches/arena-drone-v2.json";
import bulldozer from "@/data/sketches/arena-sumo-bulldozer.json";
import ninja from "@/data/sketches/arena-sumo-ninja.json";
import sumoV1 from "@/data/sketches/arena-sumo-v1.json";
import sumoV2 from "@/data/sketches/arena-sumo-v2.json";
import sumoV3 from "@/data/sketches/arena-sumo-v3.json";

export const SUMO_STEPS = [sumoV1.code, sumoV2.code, sumoV3.code];
export const SUMO_RIVALS = { bulldozer: bulldozer.code, ninja: ninja.code };
export const DRONE_STEPS = [droneV1.code, droneV2.code];

/** Every arena sketch, for the test that checks each has its precompiled fixture. */
export const ARENA_SKETCHES = [sumoV1, sumoV2, sumoV3, bulldozer, ninja, droneV1, droneV2];
