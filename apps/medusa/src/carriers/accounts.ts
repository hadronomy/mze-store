import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { Account } from "@mze-store/carriers";
import { Option } from "effect";
import { CARRIERS_MODULE } from "~/modules/carriers";
import type { CarriersModuleService } from "~/modules/carriers";
import { Known } from "~/parcels/known";
import { readUsed } from "~/parcels/used";
import type { CarrierAccountsResponse } from "./types";
import { close, open } from "./vault";

type Texts = Readonly<Record<string, string>>;

const carriersOf = (container: MedusaContainer) =>
  container.resolve<CarriersModuleService>(CARRIERS_MODULE);

export const carrierOf = (id: string) =>
  Option.getOrThrowWith(
    Known.find(id),
    () => new MedusaError(MedusaError.Types.NOT_FOUND, "The shop does not know this Carrier."),
  );

const storedAccount = async (container: MedusaContainer, id: string) => {
  const [stored] = await carriersOf(container).listCarrierAccounts({ id }, { take: 1 });

  return stored;
};

/** Every account, in the order of the Carriers, without one secret. */
export async function readAccounts(container: MedusaContainer): Promise<CarrierAccountsResponse> {
  const stored = new Map(
    (await carriersOf(container).listCarrierAccounts({})).map((account) => [account.id, account]),
  );
  const accounts = await Promise.all(
    Known.list.flatMap(({ id, account: declared }) => {
      const account = stored.get(id);

      return account
        ? [
            open(account.sealed).then((texts) => ({
              id,
              fields: Object.fromEntries(
                Object.entries<Account.Field>(declared).flatMap(([name, { isSecret }]) =>
                  isSecret ? [] : [[name, texts[name] ?? ""]],
                ),
              ),
              services: account.services,
              typed_at: account.typed_at.toISOString(),
              accepted_at: account.accepted_at.toISOString(),
              refused: account.refused_at && {
                since: account.refused_at.toISOString(),
                said: account.refusal ?? "",
              },
            })),
          ]
        : [];
    }),
  );

  return { accounts, used: await readUsed(container) };
}

/**
 * Closes what an Operator typed. The form never has a saved secret, so a secret that is empty
 * there is the one that the shop has.
 */
export async function closeTyped(
  container: MedusaContainer,
  id: string,
  typed: Texts,
): Promise<{ readonly sealed: string; readonly hasNewSecret: boolean }> {
  const { account: declared } = carrierOf(id);
  const before = await storedAccount(container, id);
  const kept: Texts = before ? await open(before.sealed) : {};
  const secrets = Object.entries<Account.Field>(declared).flatMap(([name, { isSecret }]) =>
    isSecret ? [name] : [],
  );
  const isKept = (name: string) => secrets.includes(name) && !typed[name]?.trim();
  const texts = Object.fromEntries(
    Object.keys(declared).map((name) => [
      name,
      ((isKept(name) ? kept[name] : typed[name]) ?? "").trim(),
    ]),
  );
  const mistakes = Object.entries(Account.mistakes(declared, texts));
  if (mistakes.length > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      mistakes.map(([name, why]) => `${name}: ${why}`).join(" "),
    );
  }

  return { sealed: await close(texts), hasNewSecret: !secrets.every(isKept) };
}
