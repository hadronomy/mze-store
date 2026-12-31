import type { MedusaContainer } from "@medusajs/framework/types";
import { History, Listing } from "@mze-store/catalog";
import { Effect, Layer, Schema } from "effect";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { messageOf } from "~/workflows/error-message";

/** The history of one import, in the catalog module. */
export const layer = (container: MedusaContainer, importId: string) => {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);

  return Layer.succeed(History.Service, {
    mappings: attempt(() => catalog.listMappings()),
    record: ({ change, mappings }) =>
      Schema.encodeEffect(Listing.Change)(change).pipe(
        Effect.orDie,
        Effect.flatMap((encoded) =>
          attempt(() => catalog.recordIntent(importId, encoded, mappings)),
        ),
      ),
  });
};

const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (error) => new History.HistoryFailed({ message: messageOf(error) }),
  });
