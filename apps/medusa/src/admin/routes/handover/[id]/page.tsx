import { CheckCircleSolid, XCircleSolid } from "@medusajs/icons";
import { Button, Container, Heading, Text, toast } from "@medusajs/ui";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import type { Handover, HandoverResponse } from "../../../../api/admin/handovers/[id]/types";
import { PRESS } from "../../../components/catalog/motion";
import { sdk } from "../../../lib/client";
import { formatMoment } from "../../../lib/format";

const pathOf = (id: string) => `/admin/handovers/${id}`;

const handoverOf = (id: string) =>
  queryOptions({
    queryKey: ["handover", id],
    queryFn: ({ signal }) => sdk.client.fetch<HandoverResponse>(pathOf(id), { signal }),
  });

const digits = new Intl.NumberFormat("es-ES", { useGrouping: "always" });
/** 416 429, in the way of the email that the Shopper holds. */
const spaced = (number: number) => digits.format(number).replaceAll(".", "\u2009");

const Item = ({ name, variant, quantity, picture }: Handover["items"][number]): ReactNode => (
  <li className="flex items-center gap-4 px-6 py-4">
    <span className="bg-ui-bg-component relative size-16 shrink-0 overflow-hidden rounded-lg after:absolute after:inset-0 after:rounded-lg after:shadow-[inset_0_0_0_1px_rgb(128_128_128/0.2)]">
      {picture && <img src={picture} alt="" className="size-full object-cover" />}
    </span>
    <div className="min-w-0 flex-1">
      <Text weight="plus">{name}</Text>
      {variant && <Text className="text-ui-fg-subtle">{variant}</Text>}
    </div>
    {/* The one thing that is easy to get wrong with a bag in the hand. */}
    <Text
      size="xlarge"
      weight={quantity > 1 ? "plus" : "regular"}
      className={quantity > 1 ? "tabular-nums" : "text-ui-fg-muted tabular-nums"}
    >
      × {quantity}
    </Text>
  </li>
);

const Outcome = ({ icon, children }: { icon: ReactNode; children: ReactNode }): ReactNode => (
  <div role="status" className="flex h-12 items-center justify-center gap-2">
    {icon}
    <Text weight="plus">{children}</Text>
  </div>
);

/** What an Operator sees at the counter after they scan the code of a Shopper. */
function HandoverPage(): ReactNode {
  const { id = "" } = useParams();
  const client = useQueryClient();
  const query = handoverOf(id);
  const { data, error } = useQuery(query);
  const handOver = useMutation({
    mutationFn: () => sdk.client.fetch<HandoverResponse>(pathOf(id), { method: "POST" }),
    onSuccess: (response) => client.setQueryData(query.queryKey, response),
    onError: ({ message }) => toast.error(message),
  });
  const handover = data?.handover;

  if (!handover) {
    return (
      <Container className="mx-auto max-w-md px-6 py-8 text-center">
        <Text className="text-ui-fg-subtle">
          {error ? "No parcel has this code." : "Looking for the parcel…"}
        </Text>
      </Container>
    );
  }

  return (
    <Container className="mx-auto max-w-md divide-y p-0">
      <div className="px-6 py-6 text-center">
        <Heading className="text-4xl font-medium tabular-nums">
          {spaced(handover.order_number)}
        </Heading>
        <Text size="xlarge" className="mt-1">
          {handover.shopper}
        </Text>
        {!handover.is_whole_order && (
          <Text className="text-ui-fg-subtle mt-1">This is a part of the Order.</Text>
        )}
      </div>
      <ul className="divide-y">
        {handover.items.map((item) => (
          <Item key={item.id} {...item} />
        ))}
      </ul>
      <div className="px-6 py-4">
        {handover.handed_over_at ? (
          <Outcome icon={<CheckCircleSolid className="text-ui-tag-green-icon" />}>
            Handed over. {formatMoment(handover.handed_over_at)}
          </Outcome>
        ) : handover.is_cancelled ? (
          <Outcome icon={<XCircleSolid className="text-ui-tag-red-icon" />}>
            Cancelled. Keep it in the shop.
          </Outcome>
        ) : (
          <Button
            size="xlarge"
            className={`h-12 w-full ${PRESS}`}
            isLoading={handOver.isPending}
            onClick={() => handOver.mutate()}
          >
            Hand over
          </Button>
        )}
        <Link
          to={`/orders/${handover.order_id}`}
          className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover mt-2 block py-2 text-center text-sm"
        >
          Open the Order
        </Link>
      </div>
    </Container>
  );
}

export default HandoverPage;
