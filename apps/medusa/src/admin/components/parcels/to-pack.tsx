import { clx, Container, Heading, Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { titleOf } from "../../../parcels/known";
import type { OrderToPack } from "../../../parcels/types";
import type { Box } from "../../lib/box";
import { daysAgo } from "../../lib/days";
import { plural } from "../../lib/format";
import { Thumbnail } from "../catalog/thumbnail";
import { Company, Destination, itemsIn } from "./company";
import { PackForm } from "./pack-form";

/** How long a Shopper waits for the box. After a day it asks for attention. */
function Age({ since, now }: { since: string; now: number }): ReactNode {
  const days = daysAgo(since, now);

  return (
    <Text
      size="small"
      leading="compact"
      className={clx("shrink-0", days > 1 ? "text-ui-tag-orange-text" : "text-ui-fg-muted")}
    >
      {days === 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days`}
    </Text>
  );
}

interface ToPackProps {
  readonly orders: ReadonlyArray<OrderToPack>;
  /** What is in the open box. */
  readonly openIds: ReadonlyArray<string>;
  readonly now: number;
  readonly onOpen: (orderId: string) => void;
}

/** The paid Orders that are still on the shelf. The one that waits longest is the first. */
export const ToPack = ({ orders, openIds, now, onOpen }: ToPackProps): ReactNode => (
  <Container className="overflow-hidden p-0">
    <div className="px-6 py-4">
      <Heading level="h2">To pack</Heading>
      <Text size="small" className="text-ui-fg-subtle">
        {orders.length > 0
          ? plural(orders.length, "Order")
          : "Nothing waits. A paid Order comes here by itself."}
      </Text>
    </div>
    {orders.length > 0 && (
      <ul className="divide-y border-t">
        {orders.map((order) => (
          <li key={order.order_id}>
            <button
              type="button"
              aria-current={openIds.includes(order.order_id)}
              className="aria-[current=true]:bg-ui-bg-component-hover hover:bg-ui-bg-base-hover focus-visible:shadow-borders-focus flex w-full items-start gap-x-4 px-6 py-3 text-left outline-none"
              onClick={() => onOpen(order.order_id)}
            >
              <span className="min-w-0 flex-1">
                <Text
                  as="span"
                  size="small"
                  leading="compact"
                  weight="plus"
                  className="block truncate"
                >
                  {order.receiver.name}
                </Text>
                <Text
                  as="span"
                  size="small"
                  leading="compact"
                  className="text-ui-fg-subtle mt-1 block truncate tabular-nums"
                >
                  {[
                    order.order_number,
                    order.receiver.city,
                    plural(itemsIn(order), "item"),
                    ...(order.proposal ? [titleOf(order.proposal.carrier)] : []),
                  ].join(" · ")}
                </Text>
              </span>
              <Age since={order.placed_at} now={now} />
            </button>
          </li>
        ))}
      </ul>
    )}
  </Container>
);

/** What goes in the box. */
export const Lines = ({ order }: { order: OrderToPack }): ReactNode => (
  <ul className="flex flex-col gap-y-4">
    {order.lines.map(({ id, name, variant, picture, quantity }) => (
      <li key={id} className="flex items-center gap-x-4">
        <Thumbnail src={picture} />
        <div className="min-w-0 flex-1">
          <Text size="small" leading="compact" weight="plus" className="text-pretty">
            {name}
          </Text>
          {variant && (
            <Text size="small" leading="compact" className="text-ui-fg-subtle mt-0.5">
              {variant}
            </Text>
          )}
        </div>
        {/* More than one is the easy mistake at the table. */}
        <Text
          weight={quantity > 1 ? "plus" : "regular"}
          className={clx("tabular-nums", quantity === 1 && "text-ui-fg-muted")}
        >
          × {quantity}
        </Text>
      </li>
    ))}
  </ul>
);

const LINK = "txt-compact-small-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover";

/** One of several Orders in a box, under its number. */
export const JoinedOrder = ({
  order,
  onTakeOut,
}: {
  order: OrderToPack;
  onTakeOut?: () => void;
}): ReactNode => (
  <section className="flex flex-col gap-y-3 px-6 py-4">
    <div className="flex items-center justify-between gap-x-4">
      <Link to={`/orders/${order.order_id}`} className={clx(LINK, "tabular-nums")}>
        Order {order.order_number}
      </Link>
      {onTakeOut && (
        <button
          type="button"
          className="txt-compact-small-plus text-ui-fg-subtle hover:text-ui-fg-base focus-visible:shadow-borders-focus rounded outline-none"
          onClick={onTakeOut}
        >
          Take it out
        </button>
      )}
    </div>
    <Lines order={order} />
  </section>
);

interface OpenBoxProps {
  readonly box: Box;
  readonly onPacked: () => void;
}

/** The box on the packing table: what goes in it, where it goes, and the sticker. */
export function OpenBox({ box, onPacked }: OpenBoxProps): ReactNode {
  const [order, ...joined] = box.orders;

  return (
    <Container className="divide-y p-0">
      <div className="flex items-start justify-between gap-x-4 px-6 py-4">
        <div className="min-w-0">
          <Heading level="h2" className="tabular-nums">
            {joined.length === 0
              ? `Order ${order.order_number}`
              : `${box.orders.length} Orders in 1 Parcel`}
          </Heading>
          {order.is_rest && joined.length === 0 && (
            <Text size="small" className="text-ui-fg-subtle">
              The rest of an Order. Another Parcel has the other part.
            </Text>
          )}
        </div>
        {joined.length === 0 && (
          <Link to={`/orders/${order.order_id}`} className={clx(LINK, "shrink-0 leading-7")}>
            Open the Order
          </Link>
        )}
      </div>
      {joined.length === 0 ? (
        <div className="px-6 py-4">
          <Lines order={order} />
        </div>
      ) : (
        <>
          <JoinedOrder order={order} />
          {joined.map((each) => (
            <JoinedOrder
              key={each.order_id}
              order={each}
              onTakeOut={() => box.takeOut(each.order_id)}
            />
          ))}
        </>
      )}
      <Company box={box} />
      <Destination box={box} />
      <div className="px-6 py-4">
        <PackForm box={box} isReady onPacked={onPacked}>
          {joined.length === 0 && (
            <Link
              to={`/orders/${order.order_id}/fulfillment?requires_shipping=true`}
              className="txt-compact-small-plus text-ui-fg-subtle hover:text-ui-fg-base"
            >
              Send only a part
            </Link>
          )}
        </PackForm>
      </div>
    </Container>
  );
}
