import { z } from "zod";

/** Netlist format from the brief §8. The board is always component id "uno". */
export const WireColorSchema = z.enum(["signal", "power", "data", "analog", "ground"]);
export type WireColor = z.infer<typeof WireColorSchema>;

export const EndpointSchema = z.object({
  /** Component id ("uno" for the board). */
  c: z.string().min(1),
  pin: z.string().min(1),
});
export type Endpoint = z.infer<typeof EndpointSchema>;

export const NetlistComponentSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9]*$/),
  /** Part slug from the verified library. */
  part: z.string().min(1),
  x: z.number().optional(),
  y: z.number().optional(),
  props: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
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
  components: z.array(NetlistComponentSchema),
  wires: z.array(WireSchema),
});
export type Netlist = z.infer<typeof NetlistSchema>;
