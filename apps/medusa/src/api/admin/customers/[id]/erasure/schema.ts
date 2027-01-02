import { z } from "@medusajs/framework/zod";

export const AskErasureSchema = z.object({
  /** The mailbox of the person who asked, as the Operator read or heard it. */
  email: z.string().trim().toLowerCase().pipe(z.email()),
});
export type AskErasure = z.infer<typeof AskErasureSchema>;
