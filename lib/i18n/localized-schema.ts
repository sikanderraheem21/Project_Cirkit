import { z } from "zod";
import type { Localized } from "./localized";

export const LocalizedSchema = z.object({
  en: z.string().min(1),
  ur: z.string().min(1).optional(),
}) satisfies z.ZodType<Localized>;
