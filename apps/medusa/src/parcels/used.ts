import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Known } from "./known";
import type { UsedCarriers } from "./types";

const Pages = z.object({ rows: z.array(z.object({ page: z.string() })) });

/**
 * How many of the last Parcels each Carrier brought. Some numbers do not say who wrote them, and
 * then this is the best that the shop knows. An old contract leaves the count by itself.
 */
export async function readUsed(container: MedusaContainer): Promise<UsedCarriers> {
  const { rows } = Pages.parse(
    await container.resolve(ContainerRegistrationKeys.PG_CONNECTION).raw(
      `select label.tracking_url as page from fulfillment_label as label
       join fulfillment as parcel on parcel.id = label.fulfillment_id
       where label.deleted_at is null and parcel.canceled_at is null
       order by label.created_at desc limit 300`,
    ),
  );
  const used: Record<string, number> = {};
  for (const { page } of rows) {
    const carrier = Known.recognise(page).found[0]?.carrier;
    if (carrier) {
      used[carrier] = (used[carrier] ?? 0) + 1;
    }
  }

  return used;
}
