import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { OdooBridge } from "@mze-store/odoo-bridge";
import type { StockReading } from "@mze-store/odoo-bridge";
import { Effect, Result } from "effect";
import type { OdooModuleService } from "~/modules/odoo";
import { ODOO_MODULE } from "~/modules/odoo";
import type { Stock } from "~/modules/odoo/service";
import { alertAboutBlindness, alertAboutShortages, send } from "~/odoo/alerts";
import * as MedusaOdoo from "~/odoo/connection";
import { allocate } from "./allocation";
import { BLIND, following, restock } from "./shelves";

/** After this time without a Stock Reading, the shop stops to sell what can be gone. */
export const BLIND_AFTER_MS = 15 * 60 * 1000;

export const isBlind = ({ read_at }: Stock, now = new Date()): boolean =>
  read_at === null || now.getTime() - read_at.getTime() > BLIND_AFTER_MS;

const odooOf = (container: MedusaContainer) => container.resolve<OdooModuleService>(ODOO_MODULE);

/** Writes down news about the stock, one writer at a time. */
export const noteStock = (container: MedusaContainer, news: Partial<Stock>): Promise<void> =>
  container
    .resolve(Modules.LOCKING)
    .execute("odoo-stock-record", () => odooOf(container).noteStock(news));

/**
 * Reads all the stock of Odoo and writes what differs.
 *
 * One Stock Reading at a time, in the whole shop: an old one that ends late
 * could put back a piece that is gone. It ends well when Odoo does not answer
 * too, because the next one is only a minute away.
 */
export async function bringStock(container: MedusaContainer): Promise<void> {
  const { connection } = odooOf(container);
  if (connection.apiKey === undefined) {
    return;
  }

  await container.resolve(Modules.LOCKING).execute(
    "odoo-stock",
    async () => {
      const uncounted = await odooOf(container).uncountedOrders();
      const read = await OdooBridge.readStock(uncounted).pipe(
        Effect.provide(MedusaOdoo.layer(connection)),
        Effect.result,
        Effect.runPromise,
      );
      await (Result.isSuccess(read)
        ? follow(container, read.success)
        : sellBlindly(container, read.failure.message));
    },
    { timeout: 60 },
  );
}

async function follow(
  container: MedusaContainer,
  { variants, countedOrders }: StockReading,
): Promise<void> {
  const { keep_back: keepBack } = await odooOf(container).stock();
  // Odoo leaves out what it does not sell, and gives no number for what nobody
  // counts. The web sells neither.
  const said = variants.map(({ integrationKey: key, free: decimal }) => {
    // Odoo counts some Products in parts of a piece, and nobody sells a part.
    const free = Math.floor(Number(decimal ?? 0));

    return { key, free, allocation: allocate({ free, keepBack }) };
  });

  const changed = await restock(container, following(said, countedOrders));
  // Only now, because a stop in between must leave a piece too few for sale and
  // never one too many.
  await odooOf(container).noteCounted(countedOrders);
  const now = new Date();
  await noteStock(container, {
    read_at: now,
    reason: null,
    uncounted_count: variants.filter(({ free }) => free === null).length,
    ...(changed > 0 ? { changed_at: now, changed_count: changed } : null),
  });
  await alertAboutShortages(container);
}

async function sellBlindly(container: MedusaContainer, reason: string): Promise<void> {
  await noteStock(container, { reason });
  const known = await odooOf(container).stock();
  if (!isBlind(known)) {
    return;
  }

  const stopped = await restock(container, BLIND);
  // A shop that was never open has nothing to stop.
  if (stopped > 0 && known.read_at !== null) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`Odoo is silent, so ${stopped} scarce Variants are not for sale: ${reason}`);
    await send(container, [alertAboutBlindness(stopped, known.read_at)]);
  }
}
