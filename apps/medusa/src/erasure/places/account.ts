import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { accountOf } from "~/account/customer";
import { eraseAccount, readAccount } from "~/account/service";
import { place } from "~/erasure/place";

const accountsOf = async (container: MedusaContainer, customers: ReadonlyArray<string>) =>
  (await Promise.all(customers.map((id) => accountOf(container, id)))).filter(
    (id) => id !== undefined,
  );

/** Medusa can still know an Account that is gone. */
const readIfThere = async (id: string) => {
  try {
    return [await readAccount(id)];
  } catch (error) {
    if (MedusaError.isMedusaError(error) && error.type === MedusaError.Types.NOT_FOUND) {
      return [];
    }
    throw error;
  }
};

/** How the person enters. It is in another service, and Medusa has an identity that leads there. */
export const account = place("account", {
  find: async (container, { customers }) =>
    (await Promise.all((await accountsOf(container, customers)).map(readIfThere))).flat(),
  empty: async (container, { customers }) => {
    for (const id of await accountsOf(container, customers)) {
      await eraseAccount(id);
      // This comes last, because without it nobody finds the Account again.
      const auth = container.resolve(Modules.AUTH);
      const identities = await auth.listAuthIdentities({ provider_identities: { entity_id: id } });
      await auth.deleteAuthIdentities(identities.map((identity) => identity.id));
    }
  },
});
