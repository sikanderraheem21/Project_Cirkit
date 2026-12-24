// Runs every safety rule over a circuit: `{ status, issues }` (brief §5). Zod-free and pure.
import { Circuit } from "@/lib/netlist/graph";
import type { Netlist } from "@/lib/netlist/schema";
import { RULES, type SafetyIssue, type SafetyPartLookup } from "./rules";

export type SafetyStatus = "pass" | "warn" | "block";
export type SafetyResult = { status: SafetyStatus; issues: SafetyIssue[] };

export function checkSafety(netlist: Netlist, lookup: SafetyPartLookup): SafetyResult {
  const ctx = { netlist, circuit: new Circuit(netlist), lookup };
  const issues = RULES.flatMap((rule) => rule(ctx));
  // Blocks first, so the most important problem is read first.
  issues.sort((a, b) => Number(b.level === "block") - Number(a.level === "block"));
  const status: SafetyStatus = issues.some((i) => i.level === "block")
    ? "block"
    : issues.length > 0
      ? "warn"
      : "pass";
  return { status, issues };
}

export type { SafetyIssue, SafetyLevel, SafetyPart, SafetyPartLookup, SafetyRule } from "./rules";
