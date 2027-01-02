import { defineLink } from "@medusajs/framework/utils";
import ProductModule from "@medusajs/medusa/product";
import InformationModule from "~/modules/information";

/** `product.product_information`. The record has the ID of its Product, so there is no table between them. */
export default defineLink(
  // oxlint-disable-next-line typescript/no-unsafe-assignment -- Medusa gives its own modules no type for this.
  { linkable: ProductModule.linkable.product, field: "id" },
  { ...InformationModule.linkable.productInformation.id, primaryKey: "product_id" },
  { readOnly: true },
);
