import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { Import } from "@mze-store/catalog";
import { Effect, Layer } from "effect";
import type { PreviewResponse } from "~/api/admin/catalog/types";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import * as MedusaHistory from "./history";
import { describeChange } from "./log";
import * as MedusaOdoo from "./odoo";
import * as MedusaShop from "./shop";

const MOST_PRODUCTS = 100;

/** Decides everything that an import would do, with the code of the import itself. */
export async function previewImport(container: MedusaContainer): Promise<PreviewResponse> {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const { change, report } = await Effect.runPromise(
    Import.plan().pipe(
      Effect.provide(
        Layer.mergeAll(
          MedusaShop.layer(container),
          MedusaHistory.readOnly(container),
          MedusaOdoo.layer(catalog.odoo),
        ),
      ),
      Effect.mapError(
        ({ message }) => new MedusaError(MedusaError.Types.UNEXPECTED_STATE, message),
      ),
    ),
  );

  return {
    ...(await describeChange(container, change, MOST_PRODUCTS)),
    problems: [...report.problems],
  };
}
