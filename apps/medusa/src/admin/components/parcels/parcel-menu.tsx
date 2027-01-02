import {
  ArrowUpRightOnBox,
  ArrowUturnLeft,
  DocumentText,
  EllipsisHorizontal,
  PencilSquare,
} from "@medusajs/icons";
import { DropdownMenu, IconButton } from "@medusajs/ui";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ParcelToSend } from "../../../parcels/types";
import { ordersIn } from "../../lib/format";
import { useCan } from "../../lib/me";
import { printLabel } from "../../lib/print";
import { useUnpack } from "../../lib/unpack";
import { LabelDrawer } from "./label-drawer";

interface ParcelMenuProps {
  readonly parcel: ParcelToSend;
  /** The Order whose page is open already. */
  readonly onOrder?: string | undefined;
}

/** What an Operator does to a Parcel now and then. */
export function ParcelMenu({ parcel, onOrder }: ParcelMenuProps): ReactNode {
  const opensDrawer = useRef(false);
  const [isLabelOpen, setIsLabelOpen] = useState(false);
  const canPrepare = useCan("orders.prepare");
  const { unpack, isPending } = useUnpack();
  const { page, made, carrier } = parcel.label ?? {};

  return (
    <>
      <DropdownMenu>
        <DropdownMenu.Trigger asChild>
          <IconButton
            size="small"
            variant="transparent"
            aria-label={`More for the Parcel of ${ordersIn(parcel.orders.map((order) => order.order_number))}`}
          >
            <EllipsisHorizontal />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          align="end"
          // The cursor goes to the field of the drawer, and not back to this button.
          onCloseAutoFocus={(event) => {
            if (opensDrawer.current) {
              event.preventDefault();
              opensDrawer.current = false;
            }
          }}
        >
          {page && (
            <DropdownMenu.Item asChild className="gap-x-2">
              <a href={page} target="_blank" rel="noreferrer">
                <ArrowUpRightOnBox className="text-ui-fg-subtle" />
                Open the page of the Carrier
              </a>
            </DropdownMenu.Item>
          )}
          {parcel.orders
            .filter((order) => order.order_id !== onOrder)
            .map((order) => (
              <DropdownMenu.Item key={order.order_id} asChild className="gap-x-2">
                <Link to={`/orders/${order.order_id}`}>
                  <ArrowUpRightOnBox className="text-ui-fg-subtle" />
                  Open {parcel.orders.length === 1 ? "the Order" : `Order ${order.order_number}`}
                </Link>
              </DropdownMenu.Item>
            ))}
          {made && carrier && !parcel.taken_at && (
            <DropdownMenu.Item
              className="gap-x-2"
              disabled={!canPrepare}
              onSelect={() =>
                void printLabel({ parcelId: parcel.id, carrier, boxes: made.boxes.length })
              }
            >
              <DocumentText className="text-ui-fg-subtle" />
              {made.boxes.length === 1 ? "Print the label again" : "Print the labels again"}
            </DropdownMenu.Item>
          )}
          {!parcel.delivered_at && (
            <DropdownMenu.Item
              className="gap-x-2"
              disabled={!canPrepare}
              onSelect={() => {
                opensDrawer.current = true;
                setIsLabelOpen(true);
              }}
            >
              <PencilSquare className="text-ui-fg-subtle" />
              {parcel.label ? "Change the label" : "Add a label"}
            </DropdownMenu.Item>
          )}
          {!parcel.taken_at && !parcel.delivered_at && (
            <DropdownMenu.Item
              className="gap-x-2"
              disabled={!canPrepare || isPending}
              onSelect={() => void unpack(parcel)}
            >
              <ArrowUturnLeft className="text-ui-fg-subtle" />
              Unpack
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu>
      <LabelDrawer parcel={parcel} isOpen={isLabelOpen} onClose={() => setIsLabelOpen(false)} />
    </>
  );
}
