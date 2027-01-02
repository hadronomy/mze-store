import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Container, Heading, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { OrderToPack, ParcelsResponse } from "../../parcels/types";
import { Company, Destination } from "../components/parcels/company";
import { PackForm } from "../components/parcels/pack-form";
import { ParcelCard } from "../components/parcels/parcel-card";
import { JoinedOrder } from "../components/parcels/to-pack";
import { useBox } from "../lib/box";
import { board, parcelsOf } from "../lib/parcels";

// `006-order-page` puts it first in this column, by this id.
export const config = defineWidgetConfig({
  zone: "order.details.side.after",
  id: "mze:order-parcels",
});

interface ToPackHereProps {
  readonly shelf: ParcelsResponse;
  readonly order: OrderToPack;
}

/** The page lists the items of its Order and its address already, so only what comes with it is here. */
function ToPackHere({ shelf, order }: ToPackHereProps): ReactNode {
  const box = useBox(shelf, order);
  const [, ...joined] = box.orders;

  return (
    <>
      {joined.map((each) => (
        <JoinedOrder
          key={each.order_id}
          order={each}
          onTakeOut={() => box.takeOut(each.order_id)}
        />
      ))}
      <Company box={box} />
      {joined.length > 0 && <Destination box={box} />}
      <div className="px-6 py-4">
        <PackForm box={box} />
      </div>
    </>
  );
}

/** The Parcels of an Order, with the same card and the same form as the page of all of them. */
function OrderParcelsWidget({ data: order }: DetailWidgetProps<AdminOrder>): ReactNode {
  const { data, error, dataUpdatedAt } = useQuery(parcelsOf(order.id));
  const { data: shelf } = useQuery(board);
  const waiting = shelf?.to_pack.find(({ order_id: id }) => id === order.id);
  // An Order that the Shopper collects, or that nobody can send any more, has nothing to say here.
  if (!error && !waiting && !data?.parcels.length) {
    return null;
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{data?.parcels.length === 1 ? "Parcel" : "Parcels"}</Heading>
        {error && (
          <Text size="small" className="text-ui-fg-error">
            {error.message}
          </Text>
        )}
      </div>
      {data?.parcels.map((parcel) => (
        <div key={parcel.id}>
          <ParcelCard parcel={parcel} now={dataUpdatedAt} onOrder={order.id} />
        </div>
      ))}
      {shelf && waiting && <ToPackHere shelf={shelf} order={waiting} />}
    </Container>
  );
}

export default OrderParcelsWidget;
