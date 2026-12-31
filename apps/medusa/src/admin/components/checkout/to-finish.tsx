import { ArrowUpRightOnBox } from "@medusajs/icons";
import { Button, Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { CheckoutStatusResponse } from "../../../api/admin/checkout/status/types";
import type { CheckoutEditor } from "../../lib/checkout";
import { plural } from "../../lib/format";
import { PRESS } from "../catalog/motion";
import { SHOP_STREET } from "./pickup";
import { Section } from "./section";

interface Task {
  readonly title: string;
  readonly why: string;
  readonly action?: ReactNode;
}

interface ToFinishProps {
  readonly editor: CheckoutEditor;
  readonly status: CheckoutStatusResponse | undefined;
}

const examplesConfirmed = (editor: CheckoutEditor) =>
  editor.change((settings) => ({
    ...settings,
    zones: settings.zones.map((zone) => ({
      ...zone,
      rates: zone.rates.map((rate) => ({ ...rate, is_example: false })),
    })),
  }));

function tasksOf({ editor, status }: ToFinishProps): ReadonlyArray<Task> {
  const { settings, base } = editor;
  const hasExamples = settings.zones.some(({ rates }) =>
    rates.some(({ is_example: isExample }) => isExample),
  );
  const others = base.other_options;

  return [
    ...(settings.pickup?.is_offered && !settings.pickup.address
      ? [
          {
            title: "The shop has no address",
            why: "A Shopper who collects an Order does not know where to go.",
            action: (
              <Button
                size="small"
                variant="secondary"
                className={PRESS}
                onClick={() => document.getElementById(SHOP_STREET)?.focus()}
              >
                Add the address
              </Button>
            ),
          },
        ]
      : []),
    ...(hasExamples
      ? [
          {
            title: "The delivery prices are examples",
            why: "Change them below, or confirm them as they are.",
            action: (
              <Button
                size="small"
                variant="secondary"
                className={PRESS}
                onClick={() => examplesConfirmed(editor)}
              >
                Confirm the prices
              </Button>
            ),
          },
        ]
      : []),
    ...(others.length > 0
      ? [
          {
            title: `${plural(others.length, "delivery price has", "delivery prices have")} other rules`,
            why: `This page cannot show ${others.join(", ")}.`,
            action: (
              <Button size="small" variant="secondary" className={PRESS} asChild>
                <Link to="/settings/locations">Open the locations</Link>
              </Button>
            ),
          },
        ]
      : []),
    ...(status?.payment.mode === "off"
      ? [
          {
            title: "Payments are off",
            why: "No Shopper can pay until the server has a STRIPE_API_KEY.",
          },
        ]
      : []),
    ...(status?.payment.mode === "test"
      ? [
          {
            title: "Stripe is in test mode",
            why: "The checkout works, but it takes no money until the server has a live STRIPE_API_KEY.",
            action: (
              <Button size="small" variant="secondary" className={PRESS} asChild>
                <a href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noreferrer">
                  Keys in Stripe
                  <ArrowUpRightOnBox />
                </a>
              </Button>
            ),
          },
        ]
      : []),
    ...(status && !status.emails.is_on
      ? [
          {
            title: "Emails are off",
            why: "No Shopper gets an Order Confirmation until the server has a RESEND_API_KEY and an EMAIL_FROM.",
          },
        ]
      : []),
  ];
}

/** What stands between this shop and an Order that works. It goes away when nothing does. */
export function ToFinish(props: ToFinishProps): ReactNode {
  const tasks = tasksOf(props);

  return tasks.length === 0 ? null : (
    <Section title={`${plural(tasks.length, "thing")} to finish`}>
      <ul className="divide-y">
        {tasks.map(({ title, why, action }) => (
          <li
            key={title}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-4 md:flex-nowrap"
          >
            <div className="flex min-w-0 gap-3">
              <span
                aria-hidden
                className="bg-ui-tag-orange-icon mt-[5px] size-2.5 shrink-0 rounded-[3px]"
              />
              <div>
                <Text size="small" weight="plus">
                  {title}
                </Text>
                <Text size="small" className="text-ui-fg-subtle text-pretty">
                  {why}
                </Text>
              </div>
            </div>
            <div className="shrink-0 max-md:pl-[22px]">{action}</div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
