import { Button } from "@medusajs/ui";
import type { ReactNode } from "react";
import type { ParcelToSend } from "../../../parcels/types";
import { useParcelChange } from "../../lib/parcels";
import { PRESS } from "../catalog/motion";
import { Only } from "../only";

/** An Operator saw on the page of the Carrier that the Shopper has it. */
export function DeliveredButton({ parcel }: { parcel: ParcelToSend }): ReactNode {
  const change = useParcelChange();

  return (
    <Only can="orders.prepare">
      <Button
        size="small"
        variant="secondary"
        className={PRESS}
        isLoading={change.isPending}
        onClick={() => change.mutate({ does: "arrive", ids: [parcel.id] })}
      >
        It arrived
      </Button>
    </Only>
  );
}
