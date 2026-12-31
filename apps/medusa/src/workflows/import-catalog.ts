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
import { Import, Listing, Price, ProductId, VariantId } from "@mze-store/catalog";
import { OdooBridge } from "@mze-store/odoo-bridge";
import { Cause, Data, Effect, Layer, Schedule, Schema } from "effect";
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
  /** The import to take back. Then this one does not read Odoo. */
  readonly undoes: string | null;
}

/** What the background part needs. */
type Task = Pick<ImportCatalogInput, "approve" | "undoes"> & { readonly importId: string };

const NOT_THE_LATEST =
  "Only the latest import that changed something can be undone, and only once.";

const beginImportStep = createStep(
  "begin-catalog-import",
  async ({ operatorId, approve, undoes }: ImportCatalogInput, { container }) => {
    const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
    if (undoes !== null && (await catalog.undoableImport())?.id !== undoes) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, NOT_THE_LATEST);
    }
    const started = await catalog.beginImport(operatorId, undoes);
    if (!started.isNew && (approve.length > 0 || undoes !== null)) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "An import runs now and does not know about this request. Try again when it ends.",
      );
    }

    return new StepResponse(started);
  },
);

/** Runs after the HTTP answer. The Catalog Import record tells an Operator how it ended. */
const importProductsStep = createStep(
  { name: "import-catalog-products", async: true },
  async (task: Task, { container }) => {
    await Effect.runPromise(importProducts(container, task));

    return new StepResponse(undefined);
  },
);

/** Reads the whole Odoo catalog and brings each Product up to date. */
export const importCatalogWorkflow = createWorkflow(
  "import-catalog",
  (input: WorkflowData<ImportCatalogInput>) => {
    const started = beginImportStep(input);
    when("catalog-import-is-new", started, ({ isNew }) => isNew).then(() => {
      importProductsStep({
        importId: started.record.id,
        approve: input.approve,
        undoes: input.undoes,
      });
    });

    return new WorkflowResponse(started.record);
  },
);

/** Every way that an import can end is written down, so none is left "running". */
const importProducts = (container: MedusaContainer, { importId, approve, undoes }: Task) => {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const showLife = Effect.promise(() => catalog.showLife(importId)).pipe(
    Effect.repeat(Schedule.spaced("10 seconds")),
  );
  const work = undoes === null ? read(catalog, approve) : takeBack(catalog, undoes);

  return Effect.gen(function* () {
    yield* Effect.forkChild(showLife);
    return yield* work;
  }).pipe(
    Effect.provide(
      Layer.mergeAll(MedusaShop.layer(container), MedusaHistory.layer(container, importId)),
    ),
    Effect.matchCauseEffect({
      onSuccess: (report) => Effect.promise(() => catalog.finishImport(importId, report)),
      onFailure: (cause) =>
        Effect.promise(() => catalog.failImport(importId, messageOf(Cause.squash(cause)))),
    }),
  );
};

const read = (catalog: CatalogModuleService, approve: Task["approve"]) =>
  Import.run({
    approved: approve.flatMap((approval) =>
      "variant_id" in approval
        ? [
            [
              VariantId.make(approval.variant_id),
              approval.price === null ? "none" : Price.make(approval.price),
            ] as const,
          ]
        : [],
    ),
    takenOut: approve.flatMap((approval) =>
      "product_id" in approval ? ProductId.make(approval.product_id) : [],
    ),
  }).pipe(Effect.provide(OdooBridge.patient.pipe(Layer.provide(MedusaOdoo.layer(catalog.odoo)))));

const takeBack = Effect.fnUntraced(function* (catalog: CatalogModuleService, undoes: string) {
  // Another import can end between the request and this moment. None can start now.
  const taken = yield* Effect.promise(() => catalog.undoableImport());
  if (taken?.id !== undoes) {
    return yield* new NotTheLatest();
  }

  return yield* Import.undo(yield* Schema.decodeUnknownEffect(Listing.Change)(taken.change));
});

class NotTheLatest extends Data.TaggedError("NotTheLatest") {
  override readonly message = NOT_THE_LATEST;
}
