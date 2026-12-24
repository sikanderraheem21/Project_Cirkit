// The stuff parts are made of. One place, so tin looks like tin on every part.
import type { MeshStandardMaterial } from "three";
import type { Kit } from "./kit";

/** Tin-plated steel: component legs and header pins. */
export const tin = (kit: Kit): MeshStandardMaterial => kit.plain("#c9ccd1", 0.28, 0.9);
