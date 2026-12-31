import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Button, Container, Heading, StatusBadge, Text, toast } from "@medusajs/ui";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import type {
  OrderConfirmation,
  OrderConfirmationResponse,
} from "../../api/admin/orders/[id]/confirmation/types";
import { sdk } from "../lib/client";
import { formatMoment } from "../lib/format";

export const config = defineWidgetConfig({ zone: "order.details.side.after" });

const pathOf = (orderId: string) => `/admin/orders/${orderId}/confirmation`;

const confirmationOf = (orderId: string) =>
  queryOptions({
    queryKey: ["order-confirmation", orderId],
    queryFn: ({ signal }) =>
      sdk.client.fetch<OrderConfirmationResponse>(pathOf(orderId), { signal }),
    // Medusa tries a failed email again on its own.
    refetchInterval: ({ state }) =>
      state.data?.order_confirmation.state === "sent" ? false : 5000,
  });

const BADGE = {
  none: { color: "grey", label: "Not sent" },
  sending: { color: "orange", label: "Sending" },
  sent: { color: "green", label: "Sent" },
  failed: { color: "red", label: "Failed" },
} as const satisfies Record<
  OrderConfirmation["state"],
  { readonly color: ComponentProps<typeof StatusBadge>["color"]; readonly label: string }
>;

/** Whether the Shopper got the email about their Order, and a way to send it again. */
function OrderConfirmationWidget({ data: order }: DetailWidgetProps<AdminOrder>): ReactNode {
  const client = useQueryClient();
  const query = confirmationOf(order.id);
  const { data, error } = useQuery(query);
  const send = useMutation({
    mutationFn: () =>
      sdk.client.fetch<OrderConfirmationResponse>(pathOf(order.id), { method: "POST" }),
    onSuccess: (response) => {
      client.setQueryData(query.queryKey, response);
      const { state, to } = response.order_confirmation;
      if (state === "sent") {
        toast.success(`Order Confirmation sent to ${to}`);
      } else {
        toast.error("The email was not sent. Medusa tries again in a few seconds.");
      }
    },
    onError: ({ message }) => toast.error(message),
  });
  const confirmation = data?.order_confirmation;
  const badge = confirmation && BADGE[confirmation.state];
  const isCorrected = Boolean(confirmation?.to) && confirmation?.to !== order.email;

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Order Confirmation</Heading>
        {badge && <StatusBadge color={badge.color}>{badge.label}</StatusBadge>}
      </div>
      <div className="flex items-center justify-between gap-3 px-6 py-4">
        <div className="min-w-0">
          <Text size="small" leading="compact" className="truncate">
            {error?.message ?? confirmation?.to ?? order.email}
          </Text>
          {confirmation?.at && (
            <Text size="small" leading="compact" className="text-ui-fg-subtle mt-1 tabular-nums">
              {formatMoment(confirmation.at)}
            </Text>
          )}
        </div>
        <Button
          size="small"
          variant="secondary"
          className="shrink-0"
          isLoading={send.isPending}
          disabled={!confirmation || !order.email}
          onClick={() => send.mutate()}
        >
          {confirmation?.state === "none" ? "Send" : "Send again"}
        </Button>
      </div>
      {isCorrected && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          The next one goes to {order.email}.
        </Text>
      )}
    </Container>
  );
}

export default OrderConfirmationWidget;
