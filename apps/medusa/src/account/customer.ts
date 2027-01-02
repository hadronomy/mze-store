import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

/** The name of the Account service beside each identity that Medusa keeps. */
export const ACCOUNT_SERVICE = "account";

/** The Account of a Customer. A guest has none. */
export async function accountOf(
  container: MedusaContainer,
  customerId: string,
): Promise<string | undefined> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "auth_identity",
    fields: ["provider_identities.provider", "provider_identities.entity_id"],
    filters: { app_metadata: { customer_id: customerId } },
  });

  return data
    .flatMap(({ provider_identities: identities }) => identities ?? [])
    .find((identity) => identity?.provider === ACCOUNT_SERVICE)?.entity_id;
}
