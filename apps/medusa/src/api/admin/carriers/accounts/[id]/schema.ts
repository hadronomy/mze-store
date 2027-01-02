import { z } from "@medusajs/framework/zod";

export const SaveAccountSchema = z.strictObject({
  /** The texts by the names of the fields. A secret that is not here stays as it is. */
  fields: z.record(z.string(), z.string().max(500)),
  services: z.array(z.string()).min(1, "Turn on at least one service."),
});
export type SaveAccount = z.infer<typeof SaveAccountSchema>;
