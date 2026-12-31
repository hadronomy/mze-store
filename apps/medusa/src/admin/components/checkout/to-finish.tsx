import { ArrowUpRightOnBox } from "@medusajs/icons";
import { Button } from "@medusajs/ui";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { CheckoutStatusResponse } from "../../../api/admin/checkout/status/types";
import type { CheckoutEditor } from "../../lib/checkout";
import { plural } from "../../lib/format";
import { PRESS } from "../catalog/motion";
import { Tasks } from "../tasks";
import type { Task } from "../tasks";
import { SHOP_STREET } from "./pickup";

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

  return <Tasks title={`${plural(tasks.length, "thing")} to finish`} tasks={tasks} />;
}
