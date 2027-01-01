import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Effect, Schedule } from "effect";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import { messageOf } from "~/workflows/error-message";
import { stockFor } from "./allocation";
import { alone, shelfKey, shopLocationId } from "./shelves";
import { unseenOf } from "./unseen";

/*
 * A Reservation keeps the pieces of a Cart for the Shopper who pays for them.
 *
 * It is a Medusa reservation with our name on it, so every other Cart sees at
 * once that the pieces are gone. It begins when the payment opens, and it ends
 * in one of three ways: the Cart becomes an Order, the Shopper changes the Cart,
 * or the time is over. In the last two the payment is cancelled first. So nobody
 * can pay for a piece that the shop does not keep for them.
 */

/** The name on our Reservations. The ones that Medusa makes for an Order have none. */
export const KEPT_BY = "open-payment";
export const KEPT_MS = 15 * 60 * 1000;

const time = new Intl.DateTimeFormat("en", { timeStyle: "short", timeZone: "Atlantic/Canary" });

/** Some pieces of one Inventory Item that a line of a Cart needs. */
interface Pieces {
  readonly lineId: string;
  readonly itemId: string;
  readonly title: string;
  readonly quantity: number;
}

const Kept = z.object({ cart_id: z.string(), until: z.coerce.date() });

const inventoryOf = (container: MedusaContainer) => container.resolve(Modules.INVENTORY);

const sum = (pieces: ReadonlyArray<Pick<Pieces, "itemId" | "quantity">>, itemId: string) =>
  pieces.reduce((total, piece) => total + (piece.itemId === itemId ? piece.quantity : 0), 0);

const itemsOf = (...pieces: ReadonlyArray<Pick<Pieces, "itemId">>) => [
  ...new Set(pieces.map(({ itemId }) => itemId)),
];

/** Medusa locks a Cart by its ID while the Cart becomes an Order. */
const withCart = <A>(
  container: MedusaContainer,
  cartId: string,
  job: () => Promise<A>,
): Promise<A> => container.resolve(Modules.LOCKING).execute(cartId, job, { timeout: 30 });

/** What a Cart needs from the shelves. */
async function needsOf(container: MedusaContainer, cartId: string): Promise<Array<Pieces>> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    fields: [
      "items.id",
      "items.title",
      "items.product_title",
      "items.quantity",
      "items.variant.manage_inventory",
      "items.variant.inventory_items.inventory_item_id",
      "items.variant.inventory_items.required_quantity",
    ],
    filters: { id: cartId },
  });

  return data
    .flatMap(({ items }) => items ?? [])
    .flatMap((line) =>
      line?.variant?.manage_inventory
        ? (line.variant.inventory_items ?? []).flatMap((item) =>
            item
              ? {
                  lineId: line.id,
                  itemId: item.inventory_item_id,
                  title: line.product_title ?? line.title,
                  quantity: Number(line.quantity) * Number(item.required_quantity),
                }
              : [],
          )
        : [],
    );
}

/** Every Reservation of an open payment. There are never more of them than Shoppers who pay right now. */
async function allKept(container: MedusaContainer) {
  const reservations = await inventoryOf(container).listReservationItems({ created_by: KEPT_BY });

  return reservations.map(({ id, inventory_item_id, line_item_id, quantity, metadata }) => {
    const { cart_id: cartId, until } = Kept.parse(metadata);

    return {
      id,
      cartId,
      until,
      itemId: inventory_item_id,
      lineId: line_item_id ?? "",
      quantity: Number(quantity),
    };
  });
}

const keptFor = async (container: MedusaContainer, cartId: string) =>
  (await allKept(container)).filter((kept) => kept.cartId === cartId);

const keep = (
  container: MedusaContainer,
  cartId: string,
  pieces: ReadonlyArray<Omit<Pieces, "title">>,
  until: Date,
  locationId: string,
) =>
  inventoryOf(container).createReservationItems(
    pieces.map(({ lineId, itemId, quantity }) => ({
      line_item_id: lineId,
      inventory_item_id: itemId,
      location_id: locationId,
      quantity,
      created_by: KEPT_BY,
      description: `For a payment that is open until ${time.format(until)}`,
      metadata: { cart_id: cartId, until: until.toISOString() },
    })),
  );

/** Changes what the shop keeps for a Cart to exactly these pieces. When one of them is gone, nothing changes. */
async function keepExactly(
  container: MedusaContainer,
  cartId: string,
  needs: ReadonlyArray<Pieces>,
): Promise<void> {
  const itemIds = itemsOf(...needs, ...(await keptFor(container, cartId)));
  if (itemIds.length === 0) {
    return;
  }

  const locationId = await shopLocationId(container);
  await alone(container, itemIds, async () => {
    const inventory = inventoryOf(container);
    const [kept, levels, allocations, unseen] = await Promise.all([
      keptFor(container, cartId),
      inventory.listInventoryLevels({ inventory_item_id: itemIds, location_id: locationId }),
      container.resolve<OdooModuleService>(ODOO_MODULE).allocationsOf(itemIds),
      unseenOf(container, itemIds),
    ]);
    const shelves = levels.map(({ inventory_item_id: itemId, ...level }) => ({
      itemId,
      stocked: Number(level.stocked_quantity),
      forOthers: Number(level.reserved_quantity) - sum(kept, itemId),
    }));

    refuseWhatIsGone(
      needs,
      new Map(shelves.map(({ itemId, stocked, forOthers }) => [itemId, stocked - forOthers])),
    );

    await inventory.deleteReservationItems(kept.map(({ id }) => id));
    await inventory.updateInventoryLevels(
      shelves.flatMap(({ itemId, forOthers }) => {
        const allocation = allocations.get(itemId);
        const change = sum(needs, itemId) - sum(kept, itemId);

        // A Variant that did not come from Odoo has a stock of its own.
        return allocation === undefined
          ? []
          : {
              inventory_item_id: itemId,
              location_id: locationId,
              stocked_quantity: stockFor({
                allocation,
                promised: forOthers + sum(needs, itemId),
                unseen: (unseen.get(itemId) ?? 0) + change,
              }),
            };
      }),
    );
    await keep(container, cartId, needs, new Date(Date.now() + KEPT_MS), locationId);
  });
}

function refuseWhatIsGone(needs: ReadonlyArray<Pieces>, left: ReadonlyMap<string, number>): void {
  const refusals = itemsOf(...needs).flatMap((itemId) => {
    const title = needs.find((piece) => piece.itemId === itemId)?.title;
    const available = Math.max(left.get(itemId) ?? 0, 0);

    return sum(needs, itemId) <= available
      ? []
      : available === 0
        ? `“${title}” is sold out.`
        : `“${title}”: only ${available} left.`;
  });
  if (refusals.length > 0) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      refusals.join(" "),
      MedusaError.Codes.INSUFFICIENT_INVENTORY,
    );
  }
}

/** Cancels the payments of a Cart at their provider. It fails when one is paid, and then nothing may be given back. */
async function cancelPayments(container: MedusaContainer, cartId: string): Promise<void> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    fields: ["payment_collection.payment_sessions.id"],
    filters: { id: cartId },
  });
  for (const session of data.flatMap(
    ({ payment_collection }) => payment_collection?.payment_sessions ?? [],
  )) {
    if (session) {
      await container.resolve(Modules.PAYMENT).deletePaymentSession(session.id);
    }
  }
}

/** The payment opens. It keeps the pieces, or says which ones are gone. */
export const reserveForPayment = (container: MedusaContainer, cartId: string): Promise<void> =>
  withCart(container, cartId, async () =>
    keepExactly(container, cartId, await needsOf(container, cartId)),
  );

/** Gives back what the shop keeps for a Cart. A Cart that became an Order meanwhile keeps nothing here. */
export const releaseReservation = (container: MedusaContainer, cartId: string): Promise<void> =>
  withCart(container, cartId, async () => {
    if ((await keptFor(container, cartId)).length > 0) {
      await cancelPayments(container, cartId);
      await keepExactly(container, cartId, []);
    }
  });

/** Gives back what the shop kept long enough. */
export async function releaseOldReservations(
  container: MedusaContainer,
  now = new Date(),
): Promise<void> {
  const over = (await allKept(container)).filter(({ until }) => until <= now);
  for (const cartId of new Set(over.map((kept) => kept.cartId))) {
    try {
      await releaseReservation(container, cartId);
    } catch (error) {
      // Paid a moment ago, and its Order is on the way. Or Stripe does not
      // answer, and then the payment could still go through.
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn(`The pieces of Cart ${cartId} stay reserved: ${messageOf(error)}`);
    }
  }
}

/** What to put back when a Cart does not become an Order. */
export interface SuspendedReservation {
  readonly cartId: string;
  readonly itemIds: ReadonlyArray<string>;
  readonly kept: ReadonlyArray<Omit<Pieces, "title">>;
  readonly until: string;
}

/** Long enough for Medusa to make an Order, and short enough to wait for when this process dies. */
const BLOCKED_SECONDS = 60;

/** Waits until no other Cart is at the same shelves, and keeps the others away. */
export const blockShelves = (
  container: MedusaContainer,
  cartId: string,
  itemIds: ReadonlyArray<string>,
): Promise<void> => {
  const keys = itemIds.map(shelfKey);
  const locking = container.resolve(Modules.LOCKING);

  return Effect.tryPromise(() =>
    locking.acquire(keys, { ownerId: cartId, expire: BLOCKED_SECONDS }),
  ).pipe(
    Effect.retry({ schedule: Schedule.spaced("50 millis"), times: 400 }),
    Effect.tapError(() => Effect.promise(() => locking.release(keys, { ownerId: cartId }))),
    Effect.mapError(
      () =>
        new MedusaError(
          MedusaError.Types.CONFLICT,
          "Many Shoppers buy the same Product now. Try again in a moment.",
        ),
    ),
    Effect.runPromise,
  );
};

export const openShelves = async (
  container: MedusaContainer,
  cartId: string,
  itemIds: ReadonlyArray<string>,
): Promise<void> => {
  await container.resolve(Modules.LOCKING).release(itemIds.map(shelfKey), { ownerId: cartId });
};

/**
 * Lets go of a Reservation so that Medusa can make the one of the Order.
 *
 * Medusa does that some steps later, and the last piece would be free in between.
 * So the shelves stay blocked for every other Cart until `openShelves`.
 */
export async function suspendReservation(
  container: MedusaContainer,
  cartId: string,
): Promise<SuspendedReservation> {
  const itemIds = itemsOf(...(await needsOf(container, cartId)));
  await blockShelves(container, cartId, itemIds);
  const kept = await keptFor(container, cartId);
  await container
    .resolve(Modules.LOCKING)
    .execute(itemIds, () =>
      inventoryOf(container).deleteReservationItems(kept.map(({ id }) => id)),
    );

  return {
    cartId,
    itemIds,
    kept: kept.map(({ lineId, itemId, quantity }) => ({ lineId, itemId, quantity })),
    until: (kept[0]?.until ?? new Date()).toISOString(),
  };
}

/** The Cart did not become an Order, so the Shopper still has the rest of their time. */
export async function restoreReservation(
  container: MedusaContainer,
  { cartId, itemIds, kept, until }: SuspendedReservation,
): Promise<void> {
  const locationId = await shopLocationId(container);
  await container
    .resolve(Modules.LOCKING)
    .execute([...itemIds], () => keep(container, cartId, kept, new Date(until), locationId));
  await openShelves(container, cartId, itemIds);
}

export const shelvesFor = async (
  container: MedusaContainer,
  cartId: string,
): Promise<ReadonlyArray<string>> => itemsOf(...(await needsOf(container, cartId)));
