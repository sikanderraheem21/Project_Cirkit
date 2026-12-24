import { z } from "zod";

/** Largest sketch we accept. A big Uno sketch is ~10 KB; this leaves room and stops abuse. */
export const MAX_SOURCE_BYTES = 64 * 1024;

export const CompileRequestSchema = z.object({
  source: z
    .string()
    .min(1)
    .refine((s) => new TextEncoder().encode(s).length <= MAX_SOURCE_BYTES, {
      message: "Code is too long (64 KB max).",
    }),
});
export type CompileRequest = z.infer<typeof CompileRequestSchema>;

/** One compiler message, with the line in the student's sketch. */
export const CompileDiagnosticSchema = z.object({
  line: z.number().int().nullable(),
  column: z.number().int().nullable(),
  severity: z.enum(["error", "warning"]),
  message: z.string(),
});
export type CompileDiagnostic = z.infer<typeof CompileDiagnosticSchema>;

export const CompileFailureReason = z.enum([
  "compile-error", // the code has mistakes: show the diagnostics
  "invalid", // rejected before compiling (too long, unsafe #include)
  "offline", // no compiler reachable and no precompiled copy
  "busy", // compiler queue full: try again
  "timeout", // compile took too long
]);
export type CompileFailureReason = z.infer<typeof CompileFailureReason>;

/** What /api/compile returns, and what the compiler service returns to it. */
export const CompileResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    hex: z.string().min(1),
    /** "fixture" = precompiled reference project, "compiler" = compiled now or cached. */
    from: z.enum(["fixture", "compiler"]),
    diagnostics: z.array(CompileDiagnosticSchema),
  }),
  z.object({
    ok: z.literal(false),
    reason: CompileFailureReason,
    diagnostics: z.array(CompileDiagnosticSchema),
  }),
]);
export type CompileResponse = z.infer<typeof CompileResponseSchema>;

/** What the compiler service (services/compiler/server.mjs) sends back. Validated: it is external input. */
export const ServiceResponseSchema = z.union([
  z.object({ ok: z.literal(true), hex: z.string().min(1).max(200_000), cached: z.boolean() }),
  z.object({
    ok: z.literal(false),
    reason: z.enum(["compile-error", "invalid", "busy", "timeout"]),
    output: z.string().max(50_000),
  }),
]);
export type ServiceResponse = z.infer<typeof ServiceResponseSchema>;
