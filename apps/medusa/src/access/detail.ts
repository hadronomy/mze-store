import { z } from "@medusajs/framework/zod";

/** What changed in who can enter the shop, or in who is in which Operator Group. */
export const AccessDetail = z.discriminatedUnion("what", [
  z.object({
    what: z.enum(["joined", "returned", "paused", "left"]),
    person: z.string(),
  }),
  z.object({ what: z.literal("renamed"), person: z.string(), before: z.string() }),
  z.object({
    what: z.literal("group"),
    group: z.string(),
    added: z.array(z.string()),
    removed: z.array(z.string()),
  }),
  z.object({ what: z.literal("group-ended"), group: z.string() }),
]);
export type AccessDetail = z.infer<typeof AccessDetail>;
