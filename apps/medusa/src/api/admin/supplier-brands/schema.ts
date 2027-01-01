import { z } from "@medusajs/framework/zod";

const text = z
  .string()
  .trim()
  .max(500)
  .transform((value) => value || null)
  .nullable()
  .optional();

/** Who answers for the Products of a Supplier Brand. Its name comes from Odoo. */
export const SaveMakerSchema = z.strictObject({
  maker: text,
  maker_address: text,
  maker_contact: text,
  responsible: text,
  responsible_address: text,
  responsible_contact: text,
});
export type SaveMaker = z.infer<typeof SaveMakerSchema>;
