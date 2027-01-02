import { z } from "@medusajs/framework/zod";
import { account } from "./account";
import { carts } from "./carts";
import { customers } from "./customers";
import { emails } from "./emails";
import { orders } from "./orders";
import { parcels } from "./parcels";
import { payers } from "./payers";

/**
 * Every place that knows a person, in the order that an Erasure empties them.
 *
 * The Account goes first, so that nobody enters in the middle. The Orders go last, because an old
 * Order that still has its email is how the next hour finds work that stopped halfway.
 */
export const PLACES = [account, payers, customers, carts, parcels, emails, orders] as const;

export type PlaceName = (typeof PLACES)[number]["name"];

/** How many things each place had. */
export const Receipt = z.object({
  account: z.number(),
  payers: z.number(),
  customers: z.number(),
  carts: z.number(),
  parcels: z.number(),
  emails: z.number(),
  orders: z.number(),
} satisfies Record<PlaceName, z.ZodNumber>);
export type Receipt = z.infer<typeof Receipt>;
