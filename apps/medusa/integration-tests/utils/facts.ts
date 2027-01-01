import type { MedusaContainer } from "@medusajs/framework/types";
import { INFORMATION_MODULE } from "~/modules/information";
import type { InformationModuleService } from "~/modules/information";

const SUPPLIER_BRAND = { id: "sbrand_probe", name: "Verdana" };

/** Gives Products the facts that the law asks for, so that they can be published. */
export async function giveFacts(
  container: MedusaContainer,
  ...productIds: ReadonlyArray<string>
): Promise<void> {
  const information = container.resolve<InformationModuleService>(INFORMATION_MODULE);
  await information.bringBrands([SUPPLIER_BRAND]);
  await information.writeInformation(
    productIds.map((id) => ({
      product_id: id,
      supplier_brand_id: SUPPLIER_BRAND.id,
      kind: "cosmetic",
      content_amount: 100,
      content_unit: "ml",
    })),
  );
}
