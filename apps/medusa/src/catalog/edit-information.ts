import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows";
import { Information, Offer, ProductId } from "@mze-store/catalog";
import type { Content } from "@mze-store/catalog";
import { Struct } from "effect";
import type { InformationEdit } from "~/modules/information/service";
import { saveProductInformationWorkflow } from "~/workflows/save-product-information";
import { hangImages, imagesInput } from "./images";
import { readKnown } from "./information";
import { readExisting } from "./shop";

/** What an Operator decides about one Product. An absent field stays as it is. */
export interface Edit {
  readonly id: string;
  readonly title?: string | undefined;
  readonly supplier_brand_id?: string | null | undefined;
  readonly kind?: Content.Kind | null | undefined;
  readonly latin_name?: string | null | undefined;
  readonly content?: Content.Content | null | undefined;
  readonly snippet_title?: string | null | undefined;
  readonly snippet_text?: string | null | undefined;
  readonly is_first?: boolean | undefined;
  /** These fields follow Odoo again. */
  readonly use_odoo?: ReadonlyArray<Information.Field> | undefined;
  /** The Operator saw the new values of Odoo, and keeps their own. */
  readonly keep_own?: ReadonlyArray<Information.Field> | undefined;
}

/** Saves what Operators decided. The Products of Medusa change first, and a refusal of one stops the rest. */
export async function editInformation(
  container: MedusaContainer,
  edits: ReadonlyArray<Edit>,
): Promise<void> {
  const known = await readKnown(container);
  const existing = await readExisting(
    container,
    known,
    edits.map(({ id }) => ProductId.make(id)),
  );

  const records: Array<InformationEdit> = [];
  for (const edit of edits) {
    const id = ProductId.make(edit.id);
    const stored = existing.get(id);
    if (!stored) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, `The Product “${id}” does not exist.`);
    }
    if (edit.supplier_brand_id && !known.brands.has(edit.supplier_brand_id)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "This Supplier Brand does not exist.");
    }

    const { shown } = stored;
    const following = new Set(edit.use_odoo);
    const next = following.size === 0 ? shown : withOdoo(shown, following);
    const title = edit.title ?? next.product.title;
    const changes = {
      ...(title === shown.product.title ? null : { title }),
      ...(next.product.text === shown.product.text
        ? null
        : { description: next.product.text ?? null }),
      ...(following.has("images") ? imagesInput(known, next, stored) : null),
    };
    if (Object.keys(changes).length > 0) {
      await updateProductsWorkflow(container).run({ input: { products: [{ id, ...changes }] } });
    }
    if (following.has("images")) {
      await hangImages(container, known, id, next);
    }

    const seen = new Set<Information.Field>([...following, ...(edit.keep_own ?? [])]);
    records.push({
      product_id: id,
      ...(following.has("supplierBrand")
        ? { supplier_brand_id: next.product.supplierBrand?.id ?? null }
        : edit.supplier_brand_id !== undefined && { supplier_brand_id: edit.supplier_brand_id }),
      ...(edit.kind !== undefined && { kind: edit.kind }),
      ...(edit.latin_name !== undefined && { latin_name: edit.latin_name }),
      ...(edit.content !== undefined && {
        content_amount: edit.content?.amount ?? null,
        content_unit: edit.content?.unit ?? null,
      }),
      ...(edit.snippet_title !== undefined && { snippet_title: edit.snippet_title }),
      ...(edit.snippet_text !== undefined && { snippet_text: edit.snippet_text }),
      ...(edit.is_first !== undefined && { is_first: edit.is_first }),
      odoo_news: (shown.news ?? []).filter((field) => !seen.has(field)),
    });
  }
  await saveProductInformationWorkflow(container).run({ input: records });
}

/** What a Shopper sees when these fields have the values of Odoo. */
const withOdoo = (
  { product, variants }: Offer.Shown,
  fields: ReadonlySet<Information.Field>,
): Offer.Shown => {
  const { odoo } = product;
  const own = Struct.omit(product, [...fields]);
  const title = fields.has("title") ? odoo.title : undefined;
  const shown = {
    ...own,
    ...Struct.pick(
      odoo,
      Information.fields.filter((field) => fields.has(field)),
    ),
    title: title ?? product.title,
    odoo,
  };
  if (!fields.has("images")) {
    return { product: shown, variants };
  }
  const pictured = variants.map((variant) => ({
    id: variant.id,
    ...Information.imagesOf(variant.odoo.images ?? []),
    odoo: variant.odoo,
  }));

  return {
    product: {
      ...Struct.omit(shown, ["images"]),
      ...Offer.shared(odoo.images, pictured),
    },
    variants: pictured,
  };
};
