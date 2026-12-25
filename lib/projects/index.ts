import doorAlarm from "@/data/projects/door-alarm.json";
import hotDayFan from "@/data/projects/hot-day-fan.json";
import nightLight from "@/data/projects/automatic-night-light.json";
import rainFlood from "@/data/projects/rain-flood-alert.json";
import solarMeter from "@/data/projects/solar-battery-meter.json";
import thirstyPlant from "@/data/projects/thirsty-plant-alarm.json";
import waterTank from "@/data/projects/water-tank-overflow-alarm.json";
import { z } from "zod";
import { StarterProjectSchema, type StarterProject } from "./schema";

/** All starter projects, validated. Throws (and fails the build) if a data file is invalid. */
export const STARTER_PROJECTS: readonly StarterProject[] = z
  .array(StarterProjectSchema)
  .parse([thirstyPlant, waterTank, rainFlood, solarMeter, nightLight, doorAlarm, hotDayFan]);

export function getStarterProject(slug: string): StarterProject | undefined {
  return STARTER_PROJECTS.find((p) => p.slug === slug);
}

/**
 * Until real projects exist (M4), the demo student is building the reference project,
 * so the library can show "In your project" badges.
 */
export const DEMO_CURRENT_PROJECT = "thirsty-plant-alarm";
