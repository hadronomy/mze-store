import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Button, Container, Heading, StatusBadge, Text, toast } from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import type { OrderOdooResponse, OrderSync } from "../../api/admin/orders/[id]/odoo/types";
import { PRESS } from "../components/catalog/motion";
import { sdk } from "../lib/client";
import { formatDistance, formatMoment } from "../lib/format";
import { Only } from "../components/only";

export const config = defineWidgetConfig({ zone: "order.details.side.after" });

const pathOf = (orderId: string) => `/admin/orders/${orderId}/odoo`;

const NAME = {
  order: "Sale",
  parcel: "Parcel",
  cancellation: "Cancellation",
  refund: "Refund",
} as const satisfies Record<OrderSync["kind"], string>;

const BADGE = {
  accepted: { color: "green", label: "In Odoo" },
  waiting: { color: "orange", label: "On its way" },
  blocked: { color: "grey", label: "After the sale" },
  refused: { color: "red", label: "Refused" },
  dropped: { color: "grey", label: "Not needed" },
} as const satisfies Record<
  OrderSync["state"],
  { readonly color: ComponentProps<typeof StatusBadge>["color"]; readonly label: string }
>;

/** What Odoo knows about an Order, and the Invoices that it made. */
function OrderOdooWidget({ data: order }: DetailWidgetProps<AdminOrder>): ReactNode {
  const client = useQueryClient();
  const queryKey = ["order-odoo", order.id];
  const { data, error } = useQuery({
    queryKey,
    queryFn: ({ signal }) => sdk.client.fetch<OrderOdooResponse>(pathOf(order.id), { signal }),
    // A refund or a parcel reaches Odoo a moment after the Operator saves it.
    refetchInterval: ({ state }) =>
      state.data?.records.some(({ state: record }) => record === "waiting") ? 3000 : 10_000,
  });
  const again = useMutation({
    mutationFn: ({ id }: OrderSync) =>
      sdk.client.fetch<OrderOdooResponse>(pathOf(order.id), {
        method: "POST",
        body: { record_id: id },
      }),
    onSuccess: (response, { id, kind }) => {
      client.setQueryData(queryKey, response);
      const record = response.records.find((one) => one.id === id);
      if (record?.state === "accepted") {
        // The credit note leaves by email in the same moment.
        void client.invalidateQueries({ queryKey: ["order-emails", order.id] });
        toast.success(`${NAME[kind]} is in Odoo`);
      } else {
        toast.error(record?.reason ?? "Odoo did not take it.");
      }
    },
    onError: ({ message }) => toast.error(message),
  });

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Odoo</Heading>
      </div>
      {error && (
        <Text size="small" className="text-ui-fg-error px-6 py-4">
          {error.message}
        </Text>
      )}
      {data?.records.length === 0 && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {order.total === 0
            ? "This Order costs nothing, so Odoo does not get it."
            : "Odoo gets this Order as soon as it is paid."}
        </Text>
      )}
      {data?.records.map((record) => (
        <div key={record.id} className="flex items-center justify-between gap-3 px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Text size="small" leading="compact" weight="plus" className="truncate">
                {NAME[record.kind]}
                {record.kind === "order" && record.sale_name && ` ${record.sale_name}`}
              </Text>
              <StatusBadge color={BADGE[record.state].color}>
                {BADGE[record.state].label}
              </StatusBadge>
            </div>
            {record.invoice_number && (
              <Text size="small" leading="compact" className="mt-1">
                <a
                  href={`/admin/orders/${order.id}/invoices/${record.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover tabular-nums"
                >
                  {record.kind === "refund" ? "Credit note" : "Invoice"} {record.invoice_number}
                </a>
              </Text>
            )}
            <Text
              size="small"
              leading="compact"
              className="text-ui-fg-subtle mt-1 text-pretty tabular-nums"
            >
              {newsOf(record)}
            </Text>
          </div>
          {(record.state === "refused" || (record.state === "waiting" && record.reason)) && (
            <Only can="odoo.control">
              <Button
                size="small"
                variant="secondary"
                className={`${PRESS} shrink-0`}
                isLoading={again.isPending && again.variables.id === record.id}
                disabled={again.isPending}
                onClick={() => again.mutate(record)}
              >
                Try again
              </Button>
            </Only>
          )}
        </div>
      ))}
    </Container>
  );
}

const newsOf = ({
  state,
  reason,
  next_try_at: next,
  accepted_at: accepted,
  ...record
}: OrderSync) =>
  state === "accepted"
    ? reason
      ? `The email did not leave: ${reason}`
      : formatMoment(accepted ?? record.happened_at)
    : reason && state === "waiting" && next
      ? `${reason} The next try is ${formatDistance(next)}.`
      : (reason ?? formatMoment(record.happened_at));

export default OrderOdooWidget;
