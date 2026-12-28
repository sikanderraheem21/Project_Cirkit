import { z } from "zod";

/** Limits are far above any real circuit: they stop oversized requests. */
const MAX_COMPONENTS = 60;
const MAX_WIRES = 300;

/** Netlist format from the brief §8. The board is always component id "uno". */
export const WireColorSchema = z.enum(["signal", "power", "data", "analog", "ground"]);
export type WireColor = z.infer<typeof WireColorSchema>;

export const EndpointSchema = z.object({
  /** Component id ("uno" for the board). */
  c: z.string().min(1).max(40),
  pin: z.string().min(1).max(40),
});
export type Endpoint = z.infer<typeof EndpointSchema>;

export const NetlistComponentSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z][a-z0-9]*$/)
    .max(40),
  /** Part slug from the verified library. */
  part: z.string().min(1).max(64),
  x: z.number().optional(),
  y: z.number().optional(),
  props: z
    .record(z.string(), z.union([z.number(), z.string().max(100)]))
    .refine((p) => Object.keys(p).length <= 20, { message: "Too many settings." })
    .default({}),
});
export type NetlistComponent = z.infer<typeof NetlistComponentSchema>;

export const WireSchema = z.object({
  from: EndpointSchema,
  to: EndpointSchema,
  color: WireColorSchema,
});
export type Wire = z.infer<typeof WireSchema>;

export const NetlistSchema = z.object({
  board: z.literal("arduino-uno"),
  components: z.array(NetlistComponentSchema).max(MAX_COMPONENTS),
  wires: z.array(WireSchema).max(MAX_WIRES),
});
export type Netlist = z.infer<typeof NetlistSchema>;
