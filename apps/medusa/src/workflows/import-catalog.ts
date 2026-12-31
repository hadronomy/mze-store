import type { MedusaContainer } from "@medusajs/framework/types";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  createStep,
  createWorkflow,
  StepResponse,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { Import } from "@mze-store/catalog";
import { Cause, Effect, Layer, Schedule } from "effect";
import * as MedusaHistory from "~/catalog/history";
import * as MedusaOdoo from "~/catalog/odoo";
import * as MedusaShop from "~/catalog/shop";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { messageOf } from "./error-message";

const beginImportStep = createStep(
  "begin-catalog-import",
  async (operatorId: string, { container }) => {
    const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);

    return new StepResponse(await catalog.beginImport(operatorId));
  },
);

/** Runs after the HTTP answer. The Catalog Import record tells an Operator how it ended. */
const importProductsStep = createStep(
  { name: "import-catalog-products", async: true },
  async (importId: string, { container }) => {
    await Effect.runPromise(importProducts(container, importId));

    return new StepResponse(undefined);
  },
);

/** Reads the whole Odoo catalog and brings each Product up to date. */
export const importCatalogWorkflow = createWorkflow(
  "import-catalog",
  (input: WorkflowData<{ operatorId: string }>) => {
    const started = beginImportStep(input.operatorId);
    when("catalog-import-is-new", started, ({ isNew }) => isNew).then(() => {
      importProductsStep(started.record.id);
    });

    return new WorkflowResponse(started.record);
  },
);

/** Every way that an import can end is written down, so none is left "running". */
const importProducts = (container: MedusaContainer, importId: string) => {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const showLife = Effect.promise(() => catalog.showLife(importId)).pipe(
    Effect.repeat(Schedule.spaced("10 seconds")),
  );

  return Effect.gen(function* () {
    yield* Effect.forkChild(showLife);
    return yield* Import.run();
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        MedusaShop.layer(container),
        MedusaHistory.layer(container, importId),
        MedusaOdoo.layer(catalog.odoo),
      ),
    ),
    Effect.matchCauseEffect({
      onSuccess: (report) => Effect.promise(() => catalog.finishImport(importId, report)),
      onFailure: (cause) =>
        Effect.promise(() => catalog.failImport(importId, messageOf(Cause.squash(cause)))),
    }),
  );
};
