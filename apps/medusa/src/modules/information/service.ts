import type { Context, InferTypeOf } from "@medusajs/framework/types";
import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import OdooImage from "~/modules/information/models/odoo-image";
import ProductInformation from "~/modules/information/models/product-information";
import SupplierBrand from "~/modules/information/models/supplier-brand";

export type StoredBrand = Pick<InferTypeOf<typeof SupplierBrand>, "id" | "name">;
/** What the shop knows about one Product. */
export type StoredInformation = Pick<
  InferTypeOf<typeof ProductInformation>,
  | "product_id"
  | "supplier_brand_id"
  | "odoo_title"
  | "odoo_text"
  | "odoo_supplier_brand_id"
  | "odoo_images"
  | "odoo_variant_images"
>;

export default class InformationModuleService extends MedusaService({
  OdooImage,
  ProductInformation,
  SupplierBrand,
}) {
  /** Writes each record over the one of the same Product, or as a new one. */
  @InjectTransactionManager()
  async writeInformation(
    records: ReadonlyArray<StoredInformation>,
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

  /** Brings the list of Odoo. A brand that is absent there stays: a Product can still have it. */
  @InjectTransactionManager()
  async bringBrands(
    brands: ReadonlyArray<StoredBrand>,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    const stored = new Map(
      (await this.listSupplierBrands({}, { select: ["id", "name"] }, context)).map(
        ({ id, name }) => [id, name],
      ),
    );

    await this.createSupplierBrands(
      brands.flatMap(({ id, name }) => (stored.has(id) ? [] : [{ id, name }])),
      context,
    );
    await this.updateSupplierBrands(
      brands.filter(({ id, name }) => stored.has(id) && stored.get(id) !== name),
      context,
    );
  }
}
