import { Modules } from "@medusajs/framework/utils";
import {
  createProductsWorkflow,
  deleteProductVariantsWorkflow,
  updateProductsWorkflow,
  updateProductVariantsWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { refuseIncomplete } from "~/catalog/publishing";
import { refuseEndless } from "~/stock/endless";

// Every way to publish a Product, or to take something from a Published one,
// ends in one of these workflows: the pages of the admin, the bulk editor, and
// a CSV file. A refusal rolls the workflow back.

const refuseUnsellable = async (container: MedusaContainer, productIds: ReadonlyArray<string>) => {
  await refuseIncomplete(container, productIds);
  await refuseEndless(container, productIds);
};

createProductsWorkflow.hooks.productsCreated(({ products }, { container }) =>
  refuseIncomplete(
    container,
    products.map(({ id }) => id),
  ),
);

updateProductsWorkflow.hooks.productsUpdated(({ products }, { container }) =>
  refuseUnsellable(
    container,
    products.map(({ id }) => id),
  ),
);

updateProductVariantsWorkflow.hooks.productVariantsUpdated(({ product_variants }, { container }) =>
  refuseUnsellable(
    container,
    product_variants.flatMap(({ product_id }) => product_id ?? []),
  ),
);

deleteProductVariantsWorkflow.hooks.productVariantsDeleted(async ({ ids }, { container }) => {
  const variants = await container
    .resolve(Modules.PRODUCT)
    .listProductVariants({ id: ids }, { select: ["product_id"], withDeleted: true });

  return refuseIncomplete(
    container,
    variants.flatMap(({ product_id }) => product_id ?? []),
  );
});
