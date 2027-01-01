import { ArrowUpRightOnBox } from "@medusajs/icons";
import { Button, StatusBadge } from "@medusajs/ui";
import type { ReactNode } from "react";
import type { CheckoutStatusResponse } from "../../../api/admin/checkout/status/types";
import { formatMoment } from "../../lib/format";
import { PRESS } from "../catalog/motion";
import { Fact, Section } from "../section";

const MODE = {
  off: { color: "red", text: "Off" },
  test: { color: "orange", text: "Test mode" },
  live: { color: "green", text: "Live" },
} as const;

/** The names that differ from what Stripe calls them. */
const METHODS = new Map([
  ["apple_pay", "Apple Pay"],
  ["google_pay", "Google Pay"],
  ["paypal", "PayPal"],
  ["sepa_debit", "SEPA Direct Debit"],
]);
const listed = new Intl.ListFormat("en", { type: "conjunction" });
const methodName = (name: string) => {
  const words = name.replaceAll("_", " ");

  return METHODS.get(name) ?? words.charAt(0).toUpperCase() + words.slice(1);
};

/** How Shoppers pay. Stripe decides it, so the page only shows it. */
export function Payment({
  payment: { mode, methods },
}: Pick<CheckoutStatusResponse, "payment">): ReactNode {
  const { color, text } = MODE[mode];
  const path = mode === "test" ? "test/settings" : "settings";

  return (
    <Section
      title="Payment"
      note="The shop takes the money when the Shopper pays."
      action={<StatusBadge color={color}>{text}</StatusBadge>}
    >
      {mode !== "off" && (
        <Fact
          name="Shoppers can pay with"
          action={
            <Button size="small" variant="secondary" className={PRESS} asChild>
              <a
                href={`https://dashboard.stripe.com/${path}/payment_methods`}
                target="_blank"
                rel="noreferrer"
              >
                Change in Stripe
                <ArrowUpRightOnBox />
              </a>
            </Button>
          }
        >
          {methods
            ? listed.format(methods.map(methodName)) || "Nothing yet"
            : "Stripe did not say."}
        </Fact>
      )}
    </Section>
  );
}

const MAIL = {
  "order-confirmation": "Order Confirmation",
  "on-its-way": "“On its way”",
  "ready-in-shop": "“Ready in the shop”",
  invoice: "Invoice",
  "credit-note": "Credit note",
} as const;

/** Whether Shoppers hear about their Orders. */
export function Emails({
  emails: { is_on: isOn, from, latest },
}: Pick<CheckoutStatusResponse, "emails">): ReactNode {
  const hasFailed = latest?.state === "failed";

  return (
    <Section
      title="Emails"
      note="Order Confirmation, “On its way” and “Ready in the shop”."
      action={
        isOn ? (
          <StatusBadge color={hasFailed ? "red" : "green"}>
            {hasFailed ? "The latest one failed" : "On"}
          </StatusBadge>
        ) : (
          <StatusBadge color="red">Off</StatusBadge>
        )
      }
    >
      {from && <Fact name="From">{from}</Fact>}
      {latest && (
        <Fact name="Latest">
          {MAIL[latest.kind]}, {latest.state}. {formatMoment(latest.at)}
        </Fact>
      )}
    </Section>
  );
}
