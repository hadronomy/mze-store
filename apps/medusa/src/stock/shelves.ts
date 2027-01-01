import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import { SCARCE } from "./allocation";
import { UNSEEN } from "./unseen";

export const shelfKey = (itemId: string) => `stock:${itemId}`;

/**
 * Runs `job` while nobody else changes the stock of these Inventory Items.
 *
 * Medusa locks an item by its ID when it makes a Reservation. The other key is
 * ours: a Cart that becomes an Order holds it over several steps, and Medusa
 * takes its own key in between. Ours comes first here too, or the two could wait
 * for each other.
 */
export const alone = <A>(
  container: MedusaContainer,
  itemIds: ReadonlyArray<string>,
  job: () => Promise<A>,
): Promise<A> => {
  const locking = container.resolve(Modules.LOCKING);
  const patience = { timeout: 30 };

  return locking.execute(
    itemIds.map(shelfKey),
    () => locking.execute([...itemIds], job, patience),
    patience,
  );
};

/** The one place where the shop keeps what it sells. */
export async function shopLocationId(container: MedusaContainer): Promise<string> {
  const [location] = await container
    .resolve(Modules.STOCK_LOCATION)
    .listStockLocations({}, { take: 1, select: ["id"], order: { created_at: "ASC" } });
  if (!location) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "The shop has no stock location. Seed the Territory first.",
    );
  }

  return location.id;
}

/** An Inventory Item whose numbers are not what they must be, and what they must be. */
const Difference = z.object({
  itemId: z.string(),
  free: z.coerce.number(),
  allocation: z.coerce.number(),
  stock: z.coerce.number(),
  hasLevel: z.boolean(),
  isNews: z.boolean(),
});

/** What Odoo said about one Variant. */
export interface Said {
  readonly key: string;
  readonly free: number;
  readonly allocation: number;
}

/** What the numbers must be, as SQL expressions over the query below. */
export interface Target {
  readonly free: string;
  readonly allocation: string;
  readonly said: ReadonlyArray<Said>;
  /** The Orders whose pieces these numbers leave out, and that are not marked so yet. */
  readonly counted: ReadonlyArray<string>;
}

/** The numbers of a Stock Reading. A Variant that is absent has no pieces. */
export const following = (said: ReadonlyArray<Said>, counted: ReadonlyArray<string>): Target => ({
  said,
  counted,
  free: "coalesce(said.free, 0)",
  allocation: "coalesce(said.allocation, 0)",
});

/** The numbers that stay while nobody knows what the till does. Plenty stays for sale, and a scarce Variant does not. */
export const BLIND: Target = {
  said: [],
  counted: [],
  free: "coalesce(known.free, 0)",
  allocation: `case
    when coalesce(known.quantity, 0) - coalesce(unseen.pieces, 0) <= ${SCARCE} then 0
    else known.quantity
  end`,
};

/**
 * The Variants of Odoo whose numbers differ from the target.
 *
 * This runs after every sale at the till, and nearly every Variant is right
 * already. The database compares them all in place, and only the few that differ
 * travel. To load 20,000 records of four modules for that takes seconds.
 *
 * `stock` is the rule of `stockFor`. A change there needs the same change here.
 */
async function differencesFrom(
  container: MedusaContainer,
  { said, counted, free, allocation }: Target,
  locationId: string,
  among: ReadonlyArray<string> | "all",
): Promise<ReadonlyArray<z.infer<typeof Difference>>> {
  const { rows } = await container
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw<{ readonly rows: unknown }>(
      `with said as (
       select * from unnest(cast(? as text[]), cast(? as integer[]), cast(? as integer[]))
         as said (odoo_key, free, allocation)
     ), unseen as (${UNSEEN}), shelf as (
       select
         item.inventory_item_id,
         ${free} as free,
         ${allocation} as allocation,
         known.free as known_free,
         known.quantity as known_allocation,
         level.id as level_id,
         level.stocked_quantity,
         coalesce(level.reserved_quantity, 0) as promised,
         coalesce(unseen.pieces, 0) as unseen
       from catalog_mapping as mapping
       join product_variant_inventory_item as item
         on item.variant_id = mapping.medusa_id and item.deleted_at is null
       left join said on said.odoo_key = mapping.odoo_key
       left join online_allocation as known
         on known.inventory_item_id = item.inventory_item_id and known.deleted_at is null
       left join inventory_level as level
         on level.inventory_item_id = item.inventory_item_id
         and level.location_id = ?
         and level.deleted_at is null
       left join unseen on unseen.inventory_item_id = item.inventory_item_id
       where mapping.kind = 'variant' and mapping.deleted_at is null
     ), goal as (
       select *, greatest(allocation - unseen, 0) + promised as stock from shelf
     )
     select
       inventory_item_id as "itemId",
       free,
       allocation,
       stock,
       level_id is not null as "hasLevel",
       (known_free, known_allocation) is distinct from (free, allocation) as "isNews"
     from goal
     where (
       (known_free, known_allocation) is distinct from (free, allocation)
       or stocked_quantity is distinct from stock
     ) and (? or inventory_item_id = any(cast(? as text[])))`,
      [
        said.map(({ key }) => key),
        said.map((variant) => variant.free),
        said.map((variant) => variant.allocation),
        [...counted],
        locationId,
        among === "all",
        among === "all" ? [] : [...among],
      ],
    );

  return z.array(Difference).parse(rows);
}

/**
 * Brings every Variant to its target, and tells how many got a new number. It looks without a lock, because most of the time nothing differs,
 * and looks again with one before it writes.
 */
export async function restock(container: MedusaContainer, target: Target): Promise<number> {
  const locationId = await shopLocationId(container);
  const candidates = (await differencesFrom(container, target, locationId, "all")).map(
    ({ itemId }) => itemId,
  );
  if (candidates.length === 0) {
    return 0;
  }

  return alone(container, candidates, async () => {
    const differences = await differencesFrom(container, target, locationId, candidates);
    const news = differences.filter(({ isNews }) => isNews);
    await container
      .resolve<OdooModuleService>(ODOO_MODULE)
      .allocate(
        new Map(
          news.map(({ itemId, free, allocation }) => [itemId, { free, quantity: allocation }]),
        ),
      );

    const inventory = container.resolve(Modules.INVENTORY);
    const levelsOf = (hasLevel: boolean) =>
      differences
        .filter((difference) => difference.hasLevel === hasLevel)
        .map(({ itemId, stock }) => ({
          inventory_item_id: itemId,
          location_id: locationId,
          stocked_quantity: stock,
        }));
    await inventory.createInventoryLevels(levelsOf(false));
    await inventory.updateInventoryLevels(levelsOf(true));

    return news.length;
  });
}
