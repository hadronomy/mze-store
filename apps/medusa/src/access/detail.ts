import { z } from "@medusajs/framework/zod";

const Ids = z.array(z.string());

/** What somebody did, in more words than its address has. Abilities are here by ID, because a title can change later. */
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
  z.object({
    what: z.enum(["policy", "undone"]),
    version: z.number(),
    changes: z.array(z.object({ group: z.string(), gives: Ids, takes: Ids })),
  }),
  z.object({
    what: z.literal("lent"),
    person: z.string(),
    ability: z.string(),
    until: z.iso.datetime(),
  }),
  z.object({ what: z.literal("loan-ended"), person: z.string(), ability: z.string() }),
  z.object({
    what: z.enum(["program-made", "program-changed"]),
    program: z.string(),
    abilities: Ids,
    until: z.iso.datetime(),
  }),
  z.object({ what: z.literal("program-ended"), program: z.string() }),
  z.object({ what: z.literal("account-move"), known_by: z.enum(["face", "order"]) }),
]);
export type AccessDetail = z.infer<typeof AccessDetail>;
