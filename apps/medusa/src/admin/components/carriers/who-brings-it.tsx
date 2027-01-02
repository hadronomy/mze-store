import { Select, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { Option } from "effect";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type {
  CarrierAccountsResponse,
  CarrierRulesResponse,
  ChosenService,
} from "../../../carriers/types";
import { Known } from "../../../parcels/known";
import { carrierRules, useChooseCarrier } from "../../lib/carriers";
import { Only } from "../only";
import { Section } from "../section";

type Accounts = CarrierAccountsResponse["accounts"];
type Zone = CarrierRulesResponse["zones"][number];

const NOBODY = "nobody";

/** One text for a `select`, which knows only texts. */
const keyOf = ({ carrier, service }: ChosenService) => `${carrier} ${service}`;

/** The services that the shop can use now, with the name of the Carrier that has them. */
const offersOf = (accounts: Accounts) =>
  Known.list.flatMap(({ id, title, services }) => {
    const on = accounts.find((account) => account.id === id)?.services ?? [];

    return services.flatMap((service) =>
      on.includes(service.code)
        ? [{ carrier: id, service: service.code, title: `${title} · ${service.title}` }]
        : [],
    );
  });
type Offers = ReturnType<typeof offersOf>;

/** The name of a service that the shop does not have any more, as far as the code knows it. */
const oldNameOf = ({ carrier, service }: ChosenService): string => {
  const declared = Option.getOrUndefined(Known.find(carrier));
  const title = declared?.services.find(({ code }) => code === service)?.title;

  return [declared?.title ?? carrier, title ?? service].join(" · ");
};

/** Who brings the Parcels of each place. It is a proposal, and the sticker on the box decides. */
export function WhoBringsIt({ accounts }: { accounts: Accounts }): ReactNode {
  const { data, error } = useQuery(carrierRules);
  const offers = offersOf(accounts);

  return (
    <Section
      title="Who brings it"
      note="Medusa proposes this on each Parcel. You can always change it there."
    >
      {!data && (
        <Note>
          <span className={error ? "text-ui-fg-error" : undefined}>
            {error?.message ?? "Loading…"}
          </span>
        </Note>
      )}
      {data?.zones.length === 0 && (
        <Note>
          The shop delivers nowhere yet. Add a place in{" "}
          <Link
            to="/settings/checkout"
            className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
          >
            Shipping & checkout
          </Link>
          .
        </Note>
      )}
      {data && data.zones.length > 0 && offers.length === 0 && (
        <Note>Connect a Carrier first. Then you choose here who goes to each place.</Note>
      )}
      {offers.length > 0 &&
        data?.zones.map((zone) => <ZoneRow key={zone.id} zone={zone} offers={offers} />)}
    </Section>
  );
}

const Note = ({ children }: { children: ReactNode }): ReactNode => (
  <Text size="small" className="text-ui-fg-subtle px-6 py-4 text-pretty">
    {children}
  </Text>
);

function ZoneRow({ zone, offers }: { zone: Zone; offers: Offers }): ReactNode {
  const choose = useChooseCarrier(zone);
  // The new choice shows at once. The saved one comes back when the server says no.
  const choice = choose.isPending ? choose.variables : zone.choice;
  const isGone = choice !== null && !offers.some((each) => keyOf(each) === keyOf(choice));

  return (
    <div className="grid items-start gap-x-6 gap-y-2 px-6 py-3 md:grid-cols-[10.5rem_minmax(0,1fr)]">
      <Text size="small" weight="plus" className="leading-7">
        {zone.name}
      </Text>
      <Only can="checkout.change">
        <div className="min-w-0">
          <Select
            size="small"
            value={isGone ? "" : choice ? keyOf(choice) : NOBODY}
            onValueChange={(key) => {
              const offer = offers.find((each) => keyOf(each) === key);
              choose.mutate(offer ? { carrier: offer.carrier, service: offer.service } : null);
            }}
          >
            <Select.Trigger aria-label={`Who brings the Parcels to ${zone.name}`}>
              <Select.Value placeholder="Choose another one" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={NOBODY}>No proposal</Select.Item>
              {offers.map((offer) => (
                <Select.Item key={keyOf(offer)} value={keyOf(offer)}>
                  {offer.title}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
          {isGone && (
            <Text size="small" className="text-ui-tag-orange-text mt-2 text-pretty">
              The shop does not have {oldNameOf(choice)} now, so Medusa proposes nothing here.
            </Text>
          )}
        </div>
      </Only>
    </div>
  );
}
