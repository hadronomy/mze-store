import { ProductStatus } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Lines } from "@mze-store/catalog";

/** One value travels as text, and more than one as a list. */
const any = <Value extends z.ZodType>(value: Value) =>
  z.union([value.transform((one) => [one]), z.array(value).min(1)]).optional();

const ids = any(z.string().min(1));

const moment = z.iso
  .datetime({ offset: true })
  .transform((iso) => new Date(iso))
  .optional();
const range = z.strictObject({ $gte: moment, $lte: moment }).optional();

/** What an Operator looks for on the Catalog page. The Product filters are those of Medusa's own list. */
export const CatalogFilterSchema = z.object({
  q: z.string().trim().min(1).optional(),
  product_id: ids,
  status: any(z.enum(ProductStatus)),
  category_id: ids,
  collection_id: ids,
  type_id: ids,
  tag_id: ids,
  sales_channel_id: ids,
  created_at: range,
  updated_at: range,

  kind: any(z.enum(Lines.Kind.literals)),
  proposal: z.enum(["waits", "approved"]).optional(),
  imported_at: range,
  operator_id: ids,
});
export type CatalogFilterQuery = z.infer<typeof CatalogFilterSchema>;
