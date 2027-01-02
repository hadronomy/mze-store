import { defineRouteConfig } from "@medusajs/admin-sdk";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Board } from "../../components/parcels/board";
import { Packed } from "../../components/parcels/packed";
import { OpenBox, ToPack } from "../../components/parcels/to-pack";
import { useBox } from "../../lib/box";
import type { OrderToPack, ParcelsResponse } from "../../../parcels/types";

const LABEL = "Parcels";
const GRID = "grid items-start gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]";

export const config = defineRouteConfig({ label: LABEL, nested: "/orders" });
export const handle = { breadcrumb: () => LABEL };

interface TableProps {
  readonly board: ParcelsResponse;
  readonly order: OrderToPack;
  readonly now: number;
  readonly onOpen: (orderId: string | undefined) => void;
}

/** The Orders that wait, and the box that is open. */
function Table({ board, order, now, onOpen }: TableProps): ReactNode {
  const box = useBox(board, order);

  return (
    <div className={GRID}>
      <div className="flex flex-col gap-y-3">
        <ToPack
          orders={board.to_pack}
          openIds={box.orders.map(({ order_id: id }) => id)}
          now={now}
          onOpen={onOpen}
        />
        {board.packed.length > 0 && <Packed parcels={board.packed} />}
      </div>
      <div className="max-lg:order-first lg:sticky lg:top-3">
        <OpenBox key={order.order_id} box={box} onPacked={() => onOpen(undefined)} />
      </div>
    </div>
  );
}

/** The packing table: the Orders that wait, the box that is open, and the ones by the door. */
function ToSendPage(): ReactNode {
  const [search, setSearch] = useSearchParams();
  const openId = search.get("order");
  const open = (order: string | undefined) => setSearch(order ? { order } : {}, { replace: true });

  return (
    <Board>
      {(board, now) => {
        // Without a choice, and after each box, the one that waits longest is next.
        const order = board.to_pack.find(({ order_id: id }) => id === openId) ?? board.to_pack[0];

        return order ? (
          <Table board={board} order={order} now={now} onOpen={open} />
        ) : (
          <div className={GRID}>
            <div className="flex flex-col gap-y-3">
              <ToPack orders={[]} openIds={[]} now={now} onOpen={open} />
              {board.packed.length > 0 && <Packed parcels={board.packed} />}
            </div>
          </div>
        );
      }}
    </Board>
  );
}

export default ToSendPage;
