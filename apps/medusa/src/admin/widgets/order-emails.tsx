import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Button, Container, Heading, StatusBadge, Text, toast } from "@medusajs/ui";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import type { OrderEmail, OrderEmailsResponse } from "../../api/admin/orders/[id]/emails/types";
import { sdk } from "../lib/client";
import { formatMoment } from "../lib/format";
import { Only } from "../components/only";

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
    // Medusa tries a failed email again on its own, and an Invoice comes later than the Order.
    refetchInterval: ({ state }) =>
      state.data?.emails.every(({ state: email }) => email === "sent") ? 10_000 : 5000,
  });

const NAME = {
  "order-confirmation": "Order Confirmation",
  "on-its-way": "On its way",
  "ready-in-shop": "Ready in the shop",
  invoice: "Invoice",
  "credit-note": "Credit note",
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
    mutationFn: ({ about }: OrderEmail) =>
      sdk.client.fetch<OrderEmailsResponse>(pathOf(order.id), {
        method: "POST",
        body: { about },
      }),
    onSuccess: (response, { about }) => {
      client.setQueryData(query.queryKey, response);
      const email = response.emails.find(({ about: id }) => id === about);
      if (email?.state === "sent") {
        toast.success(`${NAME[email.kind]} sent to ${email.to}`);
      } else {
        toast.error("The email was not sent. Medusa tries again in a few seconds.");
      }
    },
    onError: ({ message }) => toast.error(message),
  });
  if (data && !order.email) {
    return (
      <Container className="divide-y p-0">
        <Heading level="h2" className="px-6 py-4">
          Emails
        </Heading>
        <Text size="small" className="text-ui-fg-subtle text-pretty px-6 py-4">
          The shop forgot this buyer, and the emails with them.
        </Text>
      </Container>
    );
  }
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
        <div key={email.about} className="flex items-center justify-between gap-3 px-6 py-4">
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
          <Only can="orders.prepare">
            <Button
              size="small"
              variant="secondary"
              className="shrink-0"
              isLoading={send.isPending && send.variables.about === email.about}
              disabled={send.isPending}
              onClick={() => send.mutate(email)}
            >
              {email.state === "none" ? "Send" : "Send again"}
            </Button>
          </Only>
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
