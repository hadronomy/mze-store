import { z } from "@medusajs/framework/zod";

export const SwitchAutomaticSchema = z.strictObject({ automatic: z.boolean() });
export const KeepBackSchema = z.strictObject({ keep_back: z.number().int().min(0).max(99) });
export type KeepBack = z.infer<typeof KeepBackSchema>;

export type SwitchAutomatic = z.infer<typeof SwitchAutomaticSchema>;
