import {
  ArrowUpRightOnBox,
  ArrowUturnLeft,
  EllipsisHorizontal,
  PencilSquare,
} from "@medusajs/icons";
import { DropdownMenu, IconButton } from "@medusajs/ui";
import { useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ParcelToSend } from "../../../parcels/types";
import { useCan } from "../../lib/me";
import { useParcelChange } from "../../lib/parcels";
import { LabelDrawer } from "./label-drawer";

interface ParcelMenuProps {
  readonly parcel: ParcelToSend;
  /** The page of the Order is open already. */
  readonly isOnOrder?: boolean;
}

/** What an Operator does to a Parcel now and then. */
export function ParcelMenu({ parcel, isOnOrder = false }: ParcelMenuProps): ReactNode {
  const [isLabelOpen, setIsLabelOpen] = useState(false);
  const canPrepare = useCan("orders.prepare");
  const change = useParcelChange();
  const page = parcel.label?.page;

  return (
    <>
      <DropdownMenu>
        <DropdownMenu.Trigger asChild>
          <IconButton
            size="small"
            variant="transparent"
            aria-label={`More for the Parcel of Order ${parcel.order_number}`}
          >
            <EllipsisHorizontal />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end">
          {page && (
            <DropdownMenu.Item asChild className="gap-x-2">
              <a href={page} target="_blank" rel="noreferrer">
                <ArrowUpRightOnBox className="text-ui-fg-subtle" />
                Open the page of the Carrier
              </a>
            </DropdownMenu.Item>
          )}
          {!isOnOrder && (
            <DropdownMenu.Item asChild className="gap-x-2">
              <Link to={`/orders/${parcel.order_id}`}>
                <ArrowUpRightOnBox className="text-ui-fg-subtle" />
                Open the Order
              </Link>
            </DropdownMenu.Item>
          )}
          {!parcel.delivered_at && (
            <DropdownMenu.Item
              className="gap-x-2"
              disabled={!canPrepare}
              onSelect={() => setIsLabelOpen(true)}
            >
              <PencilSquare className="text-ui-fg-subtle" />
              {parcel.label ? "Change the number" : "Add the number"}
            </DropdownMenu.Item>
          )}
          {!parcel.taken_at && !parcel.delivered_at && (
            <DropdownMenu.Item
              className="gap-x-2"
              disabled={!canPrepare || change.isPending}
              onSelect={() => change.mutate({ does: "unpack", parcel })}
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
