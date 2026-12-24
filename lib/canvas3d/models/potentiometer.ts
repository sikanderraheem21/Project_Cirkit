// Placeholder: shows the 2D drawing on a thin board until this part gets its own model.
import { buildFlat } from "./flat";
import type { ModelBuilder } from "./types";

export const buildPotentiometer: ModelBuilder = (kit, spec) => buildFlat(kit, spec);
