import { z } from "@medusajs/framework/zod";

const LONGEST_LOAN_DAYS = 31;
const LONGEST_KEY_DAYS = 366;
const DAY = 86_400_000;

/** A moment in the future, and not too far away. */
const within = (days: number) =>
  z.iso
    .datetime()
    .transform((text) => new Date(text))
    .refine((date) => date.getTime() > Date.now(), "This moment is over.")
    .refine((date) => date.getTime() <= Date.now() + days * DAY, `At most ${days} days.`);

const Abilities = z.array(z.string()).max(100);

export const SavePolicySchema = z.strictObject({
  version: z.number().int().min(0),
  groups: z.record(z.string().min(1), Abilities),
});
export type SavePolicy = z.infer<typeof SavePolicySchema>;

export const UndoPolicySchema = z.strictObject({ version: z.number().int().min(1) });
export type UndoPolicy = z.infer<typeof UndoPolicySchema>;

export const LookSchema = z.strictObject({ group: z.string().min(1).nullable() });
export type Look = z.infer<typeof LookSchema>;

export const LendSchema = z.strictObject({
  user_id: z.string(),
  ability: z.string(),
  until: within(LONGEST_LOAN_DAYS),
});
export type Lend = z.infer<typeof LendSchema>;

export const ChangeProgramSchema = z.strictObject({
  abilities: Abilities,
  until: within(LONGEST_KEY_DAYS),
});
export type ChangeProgram = z.infer<typeof ChangeProgramSchema>;

export const MakeProgramSchema = ChangeProgramSchema.extend({
  name: z.string().trim().min(1).max(60),
});
export type MakeProgram = z.infer<typeof MakeProgramSchema>;

export const ActivityQuerySchema = z.object({
  about: z.enum(["everything", "access", "money"]).default("everything"),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type ActivityQuery = z.infer<typeof ActivityQuerySchema>;
