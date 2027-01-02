import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { EllipsisHorizontal, XMark } from "@medusajs/icons";
import type { AdminCustomer, DetailWidgetProps } from "@medusajs/framework/types";
import { Container, DropdownMenu, Heading, IconButton, Text, usePrompt } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Devices } from "../components/account/devices";
import { Email } from "../components/account/email";
import { Ways } from "../components/account/ways";
import { accountOf, useHelp } from "../lib/account";
import { useCan } from "../lib/me";

export const config = defineWidgetConfig({ zone: "customer.details.side.before" });

/** How a person enters the shop, and how an Operator helps when they cannot. */
function CustomerAccountWidget({ data: customer }: DetailWidgetProps<AdminCustomer>): ReactNode {
  const { data, error } = useQuery(accountOf(customer.id));
  const help = useHelp(customer.id);
  const prompt = usePrompt();
  const canClose = useCan("customers.devices");
  if ((!data && !error) || data?.state === "none") {
    return null;
  }

  const account = data?.state === "known" ? data.account : undefined;
  const closeAll = async () => {
    const isSure = await prompt({
      title: "Close every device?",
      description:
        "The person enters again with a code by email. An open page can work for 15 more minutes.",
      confirmText: "Close every device",
    });
    if (isSure) {
      help.mutate({ path: "devices", done: "Every device is closed." });
    }
  };

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Account</Heading>
        {account && account.devices.length > 0 && canClose && (
          <DropdownMenu>
            <DropdownMenu.Trigger asChild>
              <IconButton size="small" variant="transparent" aria-label="More for this Account">
                <EllipsisHorizontal />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              <DropdownMenu.Item className="gap-x-2" onSelect={() => void closeAll()}>
                <XMark className="text-ui-fg-subtle" />
                Close every device
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        )}
      </div>
      {account ? (
        <>
          <Email account={account} help={help} />
          <Ways ways={account.ways} help={help} />
          <Devices devices={account.devices} help={help} />
        </>
      ) : (
        <Text size="small" className="text-ui-fg-subtle text-pretty px-6 py-4">
          The Account service does not answer. This card comes back by itself.
        </Text>
      )}
    </Container>
  );
}

export default CustomerAccountWidget;
