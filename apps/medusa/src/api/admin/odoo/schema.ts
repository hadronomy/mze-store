import { z } from "@medusajs/framework/zod";

export const SwitchAutomaticSchema = z.strictObject({ automatic: z.boolean() });
export type SwitchAutomatic = z.infer<typeof SwitchAutomaticSchema>;
