import { Button, Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import type { ParcelToSend } from "../../../parcels/types";
import { ordersIn } from "../../lib/format";
import { storyOf } from "../../lib/parcel-story";
import { PRESS } from "../catalog/motion";
import { DeliveredButton } from "./delivered-button";
import { LabelLine } from "./label-line";
import { ParcelMenu } from "./parcel-menu";
import { Timeline } from "./timeline";

interface ParcelCardProps {
  readonly parcel: ParcelToSend;
  readonly now: number;
  /** The Order whose page shows this card. */
  readonly onOrder?: string;
}

/** One Parcel: where it is, its days, and its sticker. */
export function ParcelCard({ parcel, now, onOrder }: ParcelCardProps): ReactNode {
  const story = storyOf(parcel, now);
  const page = parcel.label?.page;
  const others = parcel.orders.filter((order) => order.order_id !== onOrder);

  return (
    <>
      <div className="flex items-start justify-between gap-x-4 px-6 pb-3 pt-4">
        <div>
          <Text weight="plus">{story.title}</Text>
          <Text size="small" className="text-ui-fg-subtle text-pretty">
            {story.note}
          </Text>
          {parcel.orders.length > 1 && (
            <Text size="small" className="text-ui-fg-subtle text-pretty tabular-nums">
              {onOrder ? "Together with" : "With"}{" "}
              {ordersIn(others.map((order) => order.order_number))}.
            </Text>
          )}
        </div>
        <ParcelMenu parcel={parcel} onOrder={onOrder} />
      </div>
      <Timeline
        story={story}
        now={now}
        foot={<LabelLine label={parcel.label} />}
        actions={
          <>
            {page && (
              <Button asChild size="small" variant="secondary" className={PRESS}>
                <a href={page} target="_blank" rel="noreferrer">
                  Open their page
                </a>
              </Button>
            )}
            {parcel.taken_at && !parcel.delivered_at && <DeliveredButton parcel={parcel} />}
          </>
        }
      />
    </>
  );
}
