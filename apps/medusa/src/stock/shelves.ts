import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import { SCARCE } from "./allocation";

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
  allocation: z.coerce.number(),
  stock: z.coerce.number(),
  hasLevel: z.boolean(),
  isNewAllocation: z.boolean(),
});

/** What the Online Allocations must be, as an SQL expression over the query below. */
export interface Target {
  readonly allocation: string;
  /** The Online Allocation by Odoo Integration Key. A Variant that is absent has none. */
  readonly said: ReadonlyMap<string, number>;
}

/** The numbers of a Stock Reading. */
export const following = (said: Target["said"]): Target => ({
  said,
  allocation: "coalesce(said.allocation, 0)",
});

/** The numbers that stay while nobody knows what the till does. Plenty stays for sale, and a scarce Variant does not. */
export const BLIND: Target = {
  said: new Map(),
  allocation: `case
    when coalesce(known.quantity, 0) - coalesce(level.reserved_quantity, 0) <= ${SCARCE} then 0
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
 * `greatest` is the rule of `stockFor`. A change there needs the same change here.
 */
async function differencesFrom(
  container: MedusaContainer,
  { said, allocation }: Target,
  locationId: string,
  among: ReadonlyArray<string> | "all",
): Promise<ReadonlyArray<z.infer<typeof Difference>>> {
  const { rows } = await container
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw<{ readonly rows: unknown }>(
      `with said as (
       select * from unnest(cast(? as text[]), cast(? as integer[])) as said (odoo_key, allocation)
     ), shelf as (
       select
         item.inventory_item_id,
         ${allocation} as allocation,
         known.quantity as known_allocation,
         level.id as level_id,
         level.stocked_quantity,
         coalesce(level.reserved_quantity, 0) as promised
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
       where mapping.kind = 'variant' and mapping.deleted_at is null
     )
     select
       inventory_item_id as "itemId",
       allocation,
       greatest(allocation, promised) as stock,
       level_id is not null as "hasLevel",
       known_allocation is distinct from allocation as "isNewAllocation"
     from shelf
     where (
       known_allocation is distinct from allocation
       or stocked_quantity is distinct from greatest(allocation, promised)
     ) and (? or inventory_item_id = any(cast(? as text[])))`,
      [
        [...said.keys()],
        [...said.values()],
        locationId,
        among === "all",
        among === "all" ? [] : [...among],
      ],
    );

  return z.array(Difference).parse(rows);
}

/**
 * Brings every Variant to its target, and tells how many got a new Online
 * Allocation. It looks without a lock, because most of the time nothing differs,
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
    const allocations = differences.filter(({ isNewAllocation }) => isNewAllocation);
    await container
      .resolve<OdooModuleService>(ODOO_MODULE)
      .allocate(new Map(allocations.map(({ itemId, allocation }) => [itemId, allocation])));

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

    return allocations.length;
  });
}
