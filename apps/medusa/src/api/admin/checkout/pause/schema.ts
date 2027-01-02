import { z } from "@medusajs/framework/zod";
import { PauseSchema } from "~/checkout/settings";

export const SavePauseSchema = z.strictObject({
  /** Nothing starts the Orders again. */
  pause: PauseSchema.nullable(),
});
export type SavePause = z.infer<typeof SavePauseSchema>;
