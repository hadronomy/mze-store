import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { ArrowDownTray, EllipsisHorizontal } from "@medusajs/icons";
import type { AdminCustomer, DetailWidgetProps } from "@medusajs/framework/types";
import {
  Button,
  Container,
  DropdownMenu,
  Heading,
  IconButton,
  Text,
  usePrompt,
} from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { PersonalDataResponse } from "../../erasure/types";
import { Line } from "../components/account/line";
import { Only } from "../components/only";
import { personalDataOf, useDownload, useErasure } from "../lib/erasure";
import { ordersIn, summaryOf, waitOf } from "../lib/erasure-words";
import { formatDateInside } from "../lib/format";
import { useCan } from "../lib/me";

export const config = defineWidgetConfig({ zone: "customer.details.side.after" });

/** What the shop has about a person, and the way to forget them. */
function CustomerPersonalDataWidget({
  data: customer,
}: DetailWidgetProps<AdminCustomer>): ReactNode {
  const { data, error } = useQuery(personalDataOf(customer.id));
  const copy = useDownload(`/admin/customers/${customer.id}/data`);
  const canCopy = useCan("customers.export");
  const summary = data && summaryOf(data);

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Personal data</Heading>
        {summary && canCopy && (
          <DropdownMenu>
            <DropdownMenu.Trigger asChild>
              <IconButton
                size="small"
                variant="transparent"
                isLoading={copy.isPending}
                aria-label="More for this personal data"
              >
                <EllipsisHorizontal />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              <DropdownMenu.Item className="gap-x-2" onSelect={() => copy.mutate()}>
                <ArrowDownTray className="text-ui-fg-subtle" />
                Download a copy for the person
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        )}
      </div>
      {data && summary ? (
        <Person customerId={customer.id} data={data} summary={summary} />
      ) : (
        <Text size="small" className="text-ui-fg-subtle text-pretty px-6 py-4">
          {data ? "The shop forgot this person." : (error?.message ?? "Loading…")}
        </Text>
      )}
    </Container>
  );
}

interface PersonProps {
  readonly customerId: string;
  readonly data: PersonalDataResponse;
  readonly summary: string;
}

function Person({ customerId, data, summary }: PersonProps): ReactNode {
  const { erasure, open_orders: openOrders } = data;
  const change = useErasure(customerId);
  const prompt = usePrompt();
  const ask = async () => {
    const isSure = await prompt({
      title: "Forget this person?",
      description:
        "They get a letter now, and have three days to stop it. Then the Account, the name, the addresses and the emails go for good. The Orders stay without them.",
      confirmText: "Erase in three days",
    });
    if (isSure) {
      change.mutate("ask");
    }
  };

  return (
    <div className="flex flex-col gap-4 px-6 py-4">
      <Line
        name={summary}
        detail={
          openOrders.length > 0
            ? `${ordersIn(openOrders)} ${openOrders.length === 1 ? "is" : "are"} not finished. An Erasure waits for ${openOrders.length === 1 ? "it" : "them"}.`
            : "Everything with this mailbox, also as a guest."
        }
        action={
          erasure === null && (
            <Only can="customers.erase">
              <Button
                size="small"
                variant="secondary"
                isLoading={change.isPending}
                onClick={() => void ask()}
              >
                Erase
              </Button>
            </Only>
          )
        }
      />
      {erasure && (
        <Line
          name={waitOf(erasure)}
          detail={`Asked ${formatDateInside(erasure.asked_at)}. A letter told the person.`}
          action={
            erasure.state === "waiting" && (
              <Only can="customers.erase">
                <Button
                  size="small"
                  variant="secondary"
                  isLoading={change.isPending}
                  onClick={() => change.mutate("stop")}
                >
                  Stop
                </Button>
              </Only>
            )
          }
        />
      )}
    </div>
  );
}

export default CustomerPersonalDataWidget;
