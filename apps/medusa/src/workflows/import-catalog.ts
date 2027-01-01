import { setTimeout as sleep } from "node:timers/promises";
import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { Import, Listing, Price, ProductId, VariantId } from "@mze-store/catalog";
import { OdooBridge } from "@mze-store/odoo-bridge";
import { Cause, Data, Effect, Layer, Schedule, Schema } from "effect";
import type { StartCatalogImport } from "~/api/admin/catalog/imports/schema";
import * as MedusaHistory from "~/catalog/history";
import * as MedusaShop from "~/catalog/shop";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import { alertOperators } from "~/odoo/alerts";
import * as MedusaOdoo from "~/odoo/connection";
import type { Check } from "~/modules/odoo/types";
import { checkOf, noteCheck, switchOff } from "~/odoo/contact";
import { messageOf } from "./error-message";

interface ImportCatalogInput {
  /** Absent when the shop follows Odoo with nobody's help. */
  readonly operatorId: string | null;
  readonly approve: StartCatalogImport["approve"];
  /** The import to take back. Then this one does not read Odoo. */
  readonly undoes: string | null;
  /** Something changed that an import which runs already does not know. */
  readonly needsNewRead?: boolean;
}

/** What the background part needs. */
type Task = Pick<ImportCatalogInput, "approve" | "undoes"> & {
  readonly importId: string;
  readonly isAutomatic: boolean;
};

const NOT_THE_LATEST =
  "Only the latest import that changed something can be undone, and only once.";

/** An automatic import takes some seconds. The Operator did not start it, so their request waits for its end. */
const MOST_PATIENCE_MS = 20 * 1000;
const LOOK_AGAIN_MS = 200;

const beginImportStep = createStep(
  "begin-catalog-import",
  async (
    { operatorId, approve, undoes, needsNewRead = false }: ImportCatalogInput,
    { container },
  ) => {
    const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
    const wantsMore = approve.length > 0 || undoes !== null || needsNewRead;

    for (const deadline = Date.now() + MOST_PATIENCE_MS; ; await sleep(LOOK_AGAIN_MS)) {
      if (undoes !== null && (await catalog.undoableImport())?.id !== undoes) {
        throw new MedusaError(MedusaError.Types.NOT_ALLOWED, NOT_THE_LATEST);
      }
      const started = await catalog.beginImport(operatorId, undoes);
      if (started.isNew || !wantsMore) {
        if (started.isNew && undoes !== null && operatorId !== null) {
          // The next check would bring the same change again.
          await switchOff(container, { operatorId, undid: undoes });
        }
        return new StepResponse(started);
      }
      if (started.record.started_by !== null || Date.now() > deadline) {
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "An import runs now and does not know about this request. Try again when it ends.",
        );
      }
    }
  },
);

/** Runs after the HTTP answer. The Catalog Import record tells an Operator how it ended. */
const importProductsStep = createStep(
  { name: "import-catalog-products", async: true },
  async (task: Task, { container }) => {
    await Effect.runPromise(importProducts(container, task));
    if (task.isAutomatic) {
      await alertOperators(container, task.importId);
    }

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
        isAutomatic: transform(input, ({ operatorId }) => operatorId === null),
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
  const { connection } = container.resolve<OdooModuleService>(ODOO_MODULE);
  /** Only a read says something about Odoo. */
  const note = (check: Check) =>
    undoes === null ? Effect.promise(() => noteCheck(container, check)) : Effect.void;

  return Effect.gen(function* () {
    yield* Effect.forkChild(showLife);
    // Built in here, so that an error in the building ends the import like any other.
    return undoes === null ? yield* read(connection, approve) : yield* takeBack(catalog, undoes);
  }).pipe(
    Effect.provide(
      Layer.mergeAll(MedusaShop.layer(container), MedusaHistory.layer(container, importId)),
    ),
    Effect.matchCauseEffect({
      onSuccess: (report) =>
        note({ state: "answered" }).pipe(
          Effect.ensuring(Effect.promise(() => catalog.finishImport(importId, report))),
        ),
      onFailure: (cause) => {
        const reason = messageOf(Cause.squash(cause));
        return note(checkOf(cause, reason)).pipe(
          Effect.ensuring(Effect.promise(() => catalog.failImport(importId, reason))),
        );
      },
    }),
  );
};

const read = (connection: MedusaOdoo.OdooConnection, approve: Task["approve"]) =>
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
  }).pipe(Effect.provide(OdooBridge.patient.pipe(Layer.provide(MedusaOdoo.layer(connection)))));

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
