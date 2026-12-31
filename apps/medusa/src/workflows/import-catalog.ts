import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  createStep,
  createWorkflow,
  StepResponse,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { Import, Price, VariantId } from "@mze-store/catalog";
import { Cause, Effect, Layer, Schedule } from "effect";
import type { StartCatalogImport } from "~/api/admin/catalog/imports/schema";
import * as MedusaHistory from "~/catalog/history";
import * as MedusaOdoo from "~/catalog/odoo";
import * as MedusaShop from "~/catalog/shop";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { messageOf } from "./error-message";

interface ImportCatalogInput {
  readonly operatorId: string;
  readonly approve: StartCatalogImport["approve"];
}

const beginImportStep = createStep(
  "begin-catalog-import",
  async ({ operatorId, approve }: ImportCatalogInput, { container }) => {
    const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
    const started = await catalog.beginImport(operatorId);
    if (!started.isNew && approve.length > 0) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "An import runs now and does not know about this approval. Approve again when it ends.",
      );
    }

    return new StepResponse(started);
  },
);

/** Runs after the HTTP answer. The Catalog Import record tells an Operator how it ended. */
const importProductsStep = createStep(
  { name: "import-catalog-products", async: true },
  async (
    { importId, approve }: { importId: string } & Pick<ImportCatalogInput, "approve">,
    { container },
  ) => {
    await Effect.runPromise(importProducts(container, importId, approve));

    return new StepResponse(undefined);
  },
);

/** Reads the whole Odoo catalog and brings each Product up to date. */
export const importCatalogWorkflow = createWorkflow(
  "import-catalog",
  (input: WorkflowData<ImportCatalogInput>) => {
    const started = beginImportStep(input);
    when("catalog-import-is-new", started, ({ isNew }) => isNew).then(() => {
      importProductsStep({ importId: started.record.id, approve: input.approve });
    });

    return new WorkflowResponse(started.record);
  },
);

/** Every way that an import can end is written down, so none is left "running". */
const importProducts = (
  container: MedusaContainer,
  importId: string,
  approve: ImportCatalogInput["approve"],
) => {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const showLife = Effect.promise(() => catalog.showLife(importId)).pipe(
    Effect.repeat(Schedule.spaced("10 seconds")),
  );

  return Effect.gen(function* () {
    yield* Effect.forkChild(showLife);
    return yield* Import.run({
      approved: approve.map(({ variant_id, price }) => [
        VariantId.make(variant_id),
        price === null ? "none" : Price.make(price),
      ]),
    });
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
