import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Container, Heading, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { PackForm } from "../components/parcels/pack-form";
import { ParcelCard } from "../components/parcels/parcel-card";
import { parcelsOf } from "../lib/parcels";

// `006-order-page` puts it first in this column, by this id.
export const config = defineWidgetConfig({
  zone: "order.details.side.after",
  id: "mze:order-parcels",
});

/** The Parcels of an Order, with the same card and the same form as the page of all of them. */
function OrderParcelsWidget({ data: order }: DetailWidgetProps<AdminOrder>): ReactNode {
  const { data, error, dataUpdatedAt } = useQuery(parcelsOf(order.id));
  // An Order that the Shopper collects, or that nobody can send any more, has nothing to say here.
  if (!error && !data?.to_pack && !data?.parcels.length) {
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
          <ParcelCard parcel={parcel} now={dataUpdatedAt} isOnOrder />
        </div>
      ))}
      {data?.to_pack && (
        <div className="px-6 py-4">
          <PackForm orderId={order.id} goesTo={data.to_pack.receiver.postal_code} />
        </div>
      )}
    </Container>
  );
}

export default OrderParcelsWidget;
