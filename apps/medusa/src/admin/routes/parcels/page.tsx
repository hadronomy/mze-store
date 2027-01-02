import { defineRouteConfig } from "@medusajs/admin-sdk";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Board } from "../../components/parcels/board";
import { Packed } from "../../components/parcels/packed";
import { OpenOrder, ToPack } from "../../components/parcels/to-pack";

const LABEL = "Parcels";

export const config = defineRouteConfig({ label: LABEL, nested: "/orders" });
export const handle = { breadcrumb: () => LABEL };

/** The packing table: the Orders that wait, the one that is open, and the boxes by the door. */
function ToSendPage(): ReactNode {
  const [search, setSearch] = useSearchParams();
  const openId = search.get("order");
  const open = (order: string) => setSearch({ order }, { replace: true });

  return (
    <Board>
      {({ to_pack: orders, packed }, now) => {
        // Without a choice, and after each box, the one that waits longest is next.
        const order = orders.find(({ order_id: id }) => id === openId) ?? orders[0];

        return (
          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <div className="flex flex-col gap-y-3">
              <ToPack orders={orders} openId={order?.order_id} now={now} onOpen={open} />
              {packed.length > 0 && <Packed parcels={packed} />}
            </div>
            {order && (
              <div className="max-lg:order-first lg:sticky lg:top-3">
                <OpenOrder
                  key={order.order_id}
                  order={order}
                  onPacked={() => setSearch({}, { replace: true })}
                />
              </div>
            )}
          </div>
        );
      }}
    </Board>
  );
}

export default ToSendPage;
