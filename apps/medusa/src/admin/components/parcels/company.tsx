import { Button, Text } from "@medusajs/ui";
import { useId } from "react";
import type { ReactNode } from "react";
import type { OrderToPack, Receiver } from "../../../parcels/types";
import type { Box } from "../../lib/box";
import { ordersIn, plural } from "../../lib/format";
import { useParcelChange } from "../../lib/parcels";
import { PRESS } from "../catalog/motion";
import { Only } from "../only";
import { Choice } from "./choice";

export const itemsIn = ({ lines }: OrderToPack) =>
  lines.reduce((sum, { quantity }) => sum + quantity, 0);

const firstNameOf = ({ name }: Receiver) => name.split(" ")[0] || "This person";

interface OfferProps {
  readonly note: string;
  readonly action: string;
  readonly isLoading?: boolean;
  readonly onPress: () => void;
}

const Offer = ({ note, action, isLoading = false, onPress }: OfferProps): ReactNode => (
  <div className="flex items-center justify-between gap-x-4">
    <Text
      size="small"
      leading="compact"
      className="text-ui-fg-subtle min-w-0 text-pretty tabular-nums"
    >
      {note}
    </Text>
    <Button
      size="small"
      variant="secondary"
      className={`${PRESS} shrink-0`}
      isLoading={isLoading}
      onClick={onPress}
    >
      {action}
    </Button>
  </div>
);

/** What else the shop has for the same person. Nothing goes in the box without an Operator. */
export function Company({ box }: { box: Box }): ReactNode {
  const change = useParcelChange();
  const { offers, byTheDoor } = box;
  if (offers.length === 0 && byTheDoor.length === 0) {
    return null;
  }
  const has = `${firstNameOf(box.orders[0].receiver)} has`;

  return (
    <div className="flex flex-col gap-y-3 px-6 py-4">
      <Only can="orders.prepare">
        {offers.length > 0 && (
          <Text size="small" leading="compact" weight="plus">
            {has} {offers.length === 1 ? "one more Order" : `${offers.length} more Orders`}
          </Text>
        )}
        {offers.map(({ order, isSamePlace }) => (
          <Offer
            key={order.order_id}
            note={`${order.order_number}, ${plural(itemsIn(order), "item")}, ${
              isSamePlace ? "to the same address" : `to ${order.receiver.address.join(", ")}`
            }`}
            action="Put it in this Parcel"
            onPress={() => box.join(order.order_id)}
          />
        ))}
        {byTheDoor.length > 0 && (
          <Text size="small" leading="compact" weight="plus">
            {has} {byTheDoor.length === 1 ? "a Parcel" : `${byTheDoor.length} Parcels`} by the door
          </Text>
        )}
        {byTheDoor.map(({ id, orders }) => (
          <Offer
            key={id}
            note={`With ${ordersIn(orders.map((order) => order.order_number))}. Unpack it to send everything together.`}
            action="Unpack it"
            isLoading={change.isPending}
            onPress={() => change.mutate({ does: "unpack", id })}
          />
        ))}
      </Only>
    </div>
  );
}

const AddressLines = ({ receiver }: { receiver: Receiver }): ReactNode => (
  <address className="not-italic">
    {[receiver.name, ...receiver.address, receiver.phone].map(
      (line, index) =>
        line && (
          <Text key={line} size="small" weight={index === 0 ? "plus" : "regular"}>
            {line}
          </Text>
        ),
    )}
  </address>
);

/** Where the box goes. Orders with different addresses make the Operator choose one. */
export function Destination({ box }: { box: Box }): ReactNode {
  const id = useId();
  const [first, ...others] = box.places;

  return (
    <div className="flex flex-col gap-y-3 px-6 py-4">
      {others.length === 0 ? (
        first && <AddressLines receiver={first.receiver} />
      ) : (
        <fieldset>
          <legend className="txt-small-plus mb-2">Where does it go?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {box.places.map(({ order_id: orderId, receiver }) => (
              <Choice
                key={orderId}
                name={`${id}-place`}
                isChosen={orderId === box.addressed?.order_id}
                onChoose={() => box.sendTo(orderId)}
                className="p-3"
              >
                <AddressLines receiver={receiver} />
              </Choice>
            ))}
          </div>
        </fieldset>
      )}
      {box.isShippingPaidTwice && (
        <Text size="small" className="text-ui-fg-subtle">
          They paid the shipping {box.orders.length === 2 ? "twice" : "more than once"}.
        </Text>
      )}
    </div>
  );
}
