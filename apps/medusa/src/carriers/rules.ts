import type { MedusaContainer } from "@medusajs/framework/types";
import { provinceOfPostalCode } from "@mze-store/territory/spain";
import { Option } from "effect";
import { readDeliveryZones } from "~/checkout/zones";
import { CARRIERS_MODULE } from "~/modules/carriers";
import type { CarriersModuleService } from "~/modules/carriers";
import { Known } from "~/parcels/known";
import type { Proposal } from "~/parcels/types";
import type { CarrierRulesResponse, ChosenService } from "./types";

const carriersOf = (container: MedusaContainer) =>
  container.resolve<CarriersModuleService>(CARRIERS_MODULE);

/** Every place where the shop delivers, and what an Operator chose for it. */
export async function readRules(container: MedusaContainer): Promise<CarrierRulesResponse> {
  const [zones, rules] = await Promise.all([
    readDeliveryZones(container),
    carriersOf(container).listCarrierRules({}),
  ]);
  const chosen = new Map(rules.map(({ id, carrier, service }) => [id, { carrier, service }]));

  return { zones: zones.map(({ id, name }) => ({ id, name, choice: chosen.get(id) ?? null })) };
}

/** Whether the shop has an account with this Carrier, and the service is on there. */
export async function hasService(
  container: MedusaContainer,
  { carrier, service }: ChosenService,
): Promise<boolean> {
  const [account] = await carriersOf(container).listCarrierAccounts({ id: carrier }, { take: 1 });

  return account?.services.includes(service) ?? false;
}

/** Who the shop proposes for a postal code. */
export type Propose = (postalCode: string) => Proposal | null;

/**
 * Reads the rules once, for many Parcels. A rule can be older than the contract, and then it
 * proposes nothing until somebody chooses again.
 */
export async function readProposals(container: MedusaContainer): Promise<Propose> {
  const [zones, rules, accounts] = await Promise.all([
    readDeliveryZones(container),
    carriersOf(container).listCarrierRules({}),
    carriersOf(container).listCarrierAccounts({}),
  ]);
  const services = new Map(accounts.map((account) => [account.id, account.services]));
  const proposals = new Map(
    rules.flatMap(({ id, carrier, service: code }) => {
      const declared = Option.getOrUndefined(Known.find(carrier));
      const service = declared?.services.find((each) => each.code === code);

      return declared && service && services.get(carrier)?.includes(code)
        ? [[id, { carrier: declared.id, service: service.title, code }] as const]
        : [];
    }),
  );

  return (postalCode) => {
    const province = provinceOfPostalCode(postalCode)?.code;
    const zone = zones.find((each) => province !== undefined && each.provinces.includes(province));
    const proposal = zone && proposals.get(zone.id);

    return proposal ? { ...proposal, zone: zone.name } : null;
  };
}
