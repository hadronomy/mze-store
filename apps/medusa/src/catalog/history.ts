import type { MedusaContainer } from "@medusajs/framework/types";
import { History, Lines, Listing } from "@mze-store/catalog";
import { Effect, Layer, Schema } from "effect";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { messageOf } from "~/workflows/error-message";

/** The history in the catalog module, where `importId` writes down what it is about to do. */
export const layer = (container: MedusaContainer, importId: string) => {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);

  return Layer.succeed(History.Service, {
    ...reads(catalog),
    remember: (seen) => attempt(() => catalog.rememberOdooProducts(seen)),
    record: ({ change, mappings }) =>
      Schema.encodeEffect(Listing.Change)(change).pipe(
        Effect.orDie,
        Effect.flatMap((encoded) =>
          attempt(() =>
            catalog.recordIntent(
              importId,
              { change: encoded, productIds: [...Lines.productsOf(change)] },
              mappings,
            ),
          ),
        ),
      ),
  });
};

/** The same history for a preview, which has nothing to write down. */
export const readOnly = (container: MedusaContainer) =>
  Layer.succeed(History.Service, {
    ...reads(container.resolve<CatalogModuleService>(CATALOG_MODULE)),
    remember: () => Effect.die("A preview does not write."),
    record: () => Effect.die("A preview does not write."),
  });

const reads = (catalog: CatalogModuleService) => ({
  mappings: attempt(() => catalog.listMappings()),
  roles: attempt(() => catalog.listOdooProducts()).pipe(
    Effect.map((products) => new Map(products.map(({ key, roles }) => [key, roles]))),
  ),
});

const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (error) => new History.HistoryFailed({ message: messageOf(error) }),
  });
