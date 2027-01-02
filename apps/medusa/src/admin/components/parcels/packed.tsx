import { Button, Container, Heading, Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import type { CarrierId } from "../../../parcels/known";
import type { ParcelToSend } from "../../../parcels/types";
import { plural } from "../../lib/format";
import { useParcelChange } from "../../lib/parcels";
import { PRESS } from "../catalog/motion";
import { Only } from "../only";
import { CarrierLogo } from "./carrier-logo";
import { ParcelMenu } from "./parcel-menu";
import { ParcelNumber } from "./parcel-number";

/** Each Carrier comes at its own hour, so each one has its own pile. */
const pilesOf = (parcels: ReadonlyArray<ParcelToSend>) => {
  const piles = new Map<CarrierId | null, Array<ParcelToSend>>();
  for (const parcel of parcels) {
    const carrier = parcel.label?.carrier ?? null;
    piles.set(carrier, [...(piles.get(carrier) ?? []), parcel]);
  }

  return [...piles];
};

interface PileProps {
  readonly carrier: CarrierId | null;
  readonly parcels: ReadonlyArray<ParcelToSend>;
}

function Pile({ carrier, parcels }: PileProps): ReactNode {
  const change = useParcelChange();

  return (
    <section className="border-t">
      <div className="flex min-h-14 items-center justify-between gap-x-4 px-6 py-3">
        {carrier ? (
          <CarrierLogo carrier={carrier} />
        ) : (
          <Text size="small" leading="compact" weight="plus">
            Without the page of a Carrier
          </Text>
        )}
        <Only can="orders.prepare">
          <Button
            size="small"
            variant="secondary"
            className={PRESS}
            isLoading={change.isPending}
            onClick={() => change.mutate({ does: "take", ids: parcels.map(({ id }) => id) })}
          >
            {parcels.length === 1 ? "They took it" : "They took them"}
          </Button>
        </Only>
      </div>
      <ul className="pb-2">
        {parcels.map((parcel) => (
          <li key={parcel.id} className="flex items-center gap-x-4 py-1.5 pl-6 pr-4">
            <div className="min-w-0 flex-1">
              <Text size="small" leading="compact" weight="plus" className="truncate">
                {parcel.receiver.name}
              </Text>
              <Text
                size="small"
                leading="compact"
                className="text-ui-fg-subtle mt-1 truncate tabular-nums"
              >
                {parcel.orders.map((order) => order.order_number).join(" + ")} ·{" "}
                {parcel.receiver.city}
              </Text>
            </div>
            {parcel.label ? (
              <ParcelNumber number={parcel.label.number} />
            ) : (
              <Text size="small" leading="compact" className="text-ui-fg-muted">
                No number
              </Text>
            )}
            <ParcelMenu parcel={parcel} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The boxes by the door. The emails leave when the Carrier takes them, and not before. */
export const Packed = ({ parcels }: { parcels: ReadonlyArray<ParcelToSend> }): ReactNode => (
  <Container className="p-0">
    <div className="px-6 py-4">
      <Heading level="h2">Packed</Heading>
      <Text size="small" className="text-ui-fg-subtle text-pretty">
        {plural(parcels.length, "Parcel")} by the door. Each Shopper gets their email when the
        Carrier takes it.
      </Text>
    </div>
    {pilesOf(parcels).map(([carrier, pile]) => (
      <Pile key={carrier ?? "none"} carrier={carrier} parcels={pile} />
    ))}
  </Container>
);
