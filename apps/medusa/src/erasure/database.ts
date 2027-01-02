import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

/**
 * The tables of Medusa, without its services.
 *
 * Only an Erasure uses it. The services hide a row that somebody deleted, keep the addresses that
 * nothing points to any more, and have no way to empty the history of an Order. All of them name
 * people. `integration-tests/http/erasure.spec.ts` searches every column after an Erasure, so a
 * table that changes in a new version of Medusa cannot hide.
 */
export const databaseOf = (container: MedusaContainer) =>
  container.resolve(ContainerRegistrationKeys.PG_CONNECTION);

/** The columns that say who somebody is, or where. */
const WHO = [
  "company",
  "first_name",
  "last_name",
  "address_1",
  "address_2",
  "city",
  "postal_code",
  "phone",
  // The tax ID of an Invoice.
  "metadata",
] as const;

/** The country and the Province stay, because the taxes of an Order came from them. */
export const FORGET_ADDRESS = [
  ...WHO.map((column) => `${column} = null`),
  "updated_at = now()",
].join(", ");

/** Whether an address still says who or where. `of` is its name in the query. */
export const isAddressOfSomebody = (of: string) =>
  `coalesce(${WHO.map((column) => `${of}.${column}::text`).join(", ")}) is not null`;
