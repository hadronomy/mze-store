import type { Context, InferTypeOf } from "@medusajs/framework/types";
import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import OdooImage from "~/modules/information/models/odoo-image";
import ProductInformation from "~/modules/information/models/product-information";
import SupplierBrand from "~/modules/information/models/supplier-brand";

type Brand = InferTypeOf<typeof SupplierBrand>;
type Record = InferTypeOf<typeof ProductInformation>;

export type StoredBrand = Pick<Brand, "id" | "name">;
/** Who answers for the Products of a Supplier Brand. */
export type BrandMaker = Pick<
  Brand,
  | "maker"
  | "maker_address"
  | "maker_contact"
  | "responsible"
  | "responsible_address"
  | "responsible_contact"
>;

/** What an import writes about one Product. */
export type StoredInformation = Pick<
  Record,
  | "product_id"
  | "supplier_brand_id"
  | "odoo_title"
  | "odoo_text"
  | "odoo_supplier_brand_id"
  | "odoo_images"
  | "odoo_variant_images"
  | "odoo_news"
>;
/** Some fields of one Product. The others stay as they are. */
export type InformationEdit = Pick<Record, "product_id"> &
  Partial<
    StoredInformation &
      Pick<
        Record,
        | "kind"
        | "latin_name"
        | "content_amount"
        | "content_unit"
        | "snippet_title"
        | "snippet_text"
        | "is_first"
      >
  >;

export default class InformationModuleService extends MedusaService({
  OdooImage,
  ProductInformation,
  SupplierBrand,
}) {
  /** Writes each edit to the record of its Product, or to a new one. */
  @InjectTransactionManager()
  async writeInformation(
    records: ReadonlyArray<InformationEdit>,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    const stored = await this.listProductInformations(
      { product_id: records.map(({ product_id }) => product_id) },
      { select: ["id", "product_id"] },
      context,
    );
    const ids = new Map(stored.map(({ id, product_id }) => [product_id, id]));

    await this.createProductInformations(
      records.filter(({ product_id }) => !ids.has(product_id)),
      context,
    );
    await this.updateProductInformations(
      records.flatMap((record) => {
        const id = ids.get(record.product_id);
        return id === undefined ? [] : [{ ...record, id }];
      }),
      context,
    );
  }

  /**
   * Brings the list of Odoo, and tells which brands got a new name. A brand that is absent
   * there stays: a Product can still have it.
   */
  @InjectTransactionManager()
  async bringBrands(
    brands: ReadonlyArray<StoredBrand>,
    @MedusaContext() context: Context = {},
  ): Promise<ReadonlyArray<string>> {
    const stored = new Map(
      (await this.listSupplierBrands({}, { select: ["id", "name"] }, context)).map(
        ({ id, name }) => [id, name],
      ),
    );

    await this.createSupplierBrands(
      brands.flatMap(({ id, name }) => (stored.has(id) ? [] : [{ id, name }])),
      context,
    );
    const renamed = brands.filter(({ id, name }) => stored.has(id) && stored.get(id) !== name);
    await this.updateSupplierBrands(renamed, context);

    return renamed.map(({ id }) => id);
  }
}
