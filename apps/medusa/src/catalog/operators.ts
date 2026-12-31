import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

/** The name of each Operator, by ID. One that is gone has none. */
export async function readOperators(container: MedusaContainer, ids: ReadonlyArray<string>) {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "user",
    fields: ["id", "email", "first_name"],
    filters: { id: [...new Set(ids)] },
  });

  return new Map(data.map(({ id, email, first_name }) => [id, first_name || email]));
}
