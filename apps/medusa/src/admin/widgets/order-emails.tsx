import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Button, Container, Heading, StatusBadge, Text, toast } from "@medusajs/ui";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import type { OrderEmail, OrderEmailsResponse } from "../../api/admin/orders/[id]/emails/types";
import { sdk } from "../lib/client";
import { formatMoment } from "../lib/format";

export const config = defineWidgetConfig({ zone: "order.details.side.after" });

const pathOf = (orderId: string) => `/admin/orders/${orderId}/emails`;

const emailsOf = (orderId: string, fulfillments: AdminOrder["fulfillments"]) =>
  queryOptions({
    // Medusa loads the Order again after each change to a parcel, so the parcels
    // in the key bring their emails with them.
    queryKey: [
      "order-emails",
      orderId,
      (fulfillments ?? []).map(({ id, shipped_at }) => [id, shipped_at]),
    ],
    queryFn: ({ signal }) => sdk.client.fetch<OrderEmailsResponse>(pathOf(orderId), { signal }),
    placeholderData: (previous?: OrderEmailsResponse) => previous,
    // Medusa tries a failed email again on its own.
    refetchInterval: ({ state }) =>
      state.data?.emails.every(({ state: email }) => email === "sent") ? false : 5000,
  });

const NAME = {
  "order-confirmation": "Order Confirmation",
  "on-its-way": "On its way",
  "ready-in-shop": "Ready in the shop",
} as const satisfies Record<OrderEmail["kind"], string>;

const BADGE = {
  none: { color: "grey", label: "Not sent" },
  sending: { color: "orange", label: "Sending" },
  sent: { color: "green", label: "Sent" },
  failed: { color: "red", label: "Failed" },
} as const satisfies Record<
  OrderEmail["state"],
  { readonly color: ComponentProps<typeof StatusBadge>["color"]; readonly label: string }
>;

/** Which emails the Shopper got about their Order, and a way to send each one again. */
function OrderEmailsWidget({ data: order }: DetailWidgetProps<AdminOrder>): ReactNode {
  const client = useQueryClient();
  const query = emailsOf(order.id, order.fulfillments);
  const { data, error } = useQuery(query);
  const send = useMutation({
    mutationFn: ({ fulfillment_id }: OrderEmail) =>
      sdk.client.fetch<OrderEmailsResponse>(pathOf(order.id), {
        method: "POST",
        body: fulfillment_id ? { fulfillment_id } : {},
      }),
    onSuccess: (response, { fulfillment_id: about }) => {
      client.setQueryData(query.queryKey, response);
      const email = response.emails.find(({ fulfillment_id: id }) => id === about);
      if (email?.state === "sent") {
        toast.success(`${NAME[email.kind]} sent to ${email.to}`);
      } else {
        toast.error("The email was not sent. Medusa tries again in a few seconds.");
      }
    },
    onError: ({ message }) => toast.error(message),
  });
  const isCorrected = data?.emails.some(({ to }) => to !== null && to !== order.email);

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Emails</Heading>
      </div>
      {error && (
        <Text size="small" className="text-ui-fg-error px-6 py-4">
          {error.message}
        </Text>
      )}
      {data?.emails.map((email) => (
        <div
          key={email.fulfillment_id ?? order.id}
          className="flex items-center justify-between gap-3 px-6 py-4"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Text size="small" leading="compact" weight="plus" className="truncate">
                {NAME[email.kind]}
              </Text>
              <StatusBadge color={BADGE[email.state].color}>{BADGE[email.state].label}</StatusBadge>
            </div>
            <Text size="small" leading="compact" className="text-ui-fg-subtle mt-1 truncate">
              {email.to ?? order.email}
            </Text>
            {email.at && (
              <Text size="small" leading="compact" className="text-ui-fg-subtle mt-1 tabular-nums">
                {formatMoment(email.at)}
              </Text>
            )}
          </div>
          <Button
            size="small"
            variant="secondary"
            className="shrink-0"
            isLoading={send.isPending && send.variables.fulfillment_id === email.fulfillment_id}
            disabled={send.isPending || !order.email}
            onClick={() => send.mutate(email)}
          >
            {email.state === "none" ? "Send" : "Send again"}
          </Button>
        </div>
      ))}
      {isCorrected && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          The next one goes to {order.email}.
        </Text>
      )}
    </Container>
  );
}

export default OrderEmailsWidget;
