import { z } from "@medusajs/framework/zod";
import { Content, Information } from "@mze-store/catalog";

const MOST_PRODUCTS = 500;

const text = (longest: number) =>
  z
    .string()
    .trim()
    .max(longest)
    .transform((value) => value || null)
    .nullable();
const fields = z.array(z.enum(Information.fields));

/** What an Operator decides about some Products. An absent field stays as it is, and `null` empties it. */
export const EditInformationSchema = z.strictObject({
  products: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        title: z.string().trim().min(1).max(200).optional(),
        supplier_brand_id: z.string().min(1).nullable().optional(),
        kind: z.enum(Content.Kind.literals).nullable().optional(),
        latin_name: text(200).optional(),
        snippet_title: text(200).optional(),
        snippet_text: text(500).optional(),
        is_first: z.boolean().optional(),
        content: z
          .strictObject({ amount: z.number().positive(), unit: z.enum(Content.Unit.literals) })
          .nullable()
          .optional(),
        use_odoo: fields.optional(),
        keep_own: fields.optional(),
      }),
    )
    .min(1)
    .max(MOST_PRODUCTS),
});
export type EditInformation = z.infer<typeof EditInformationSchema>;
