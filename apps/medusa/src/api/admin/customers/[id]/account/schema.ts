import { z } from "@medusajs/framework/zod";

export const MoveAccountSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  /** How the Operator knows who asks: they saw the person, or the person named an Order. */
  known_by: z.enum(["face", "order"]),
});
export type MoveAccount = z.infer<typeof MoveAccountSchema>;
