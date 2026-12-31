import { DatePicker, Switch, Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import type { CheckoutEditor } from "../../lib/checkout";
import { formatDay } from "../../lib/format";
import { Section } from "../section";

const localDay = new Intl.DateTimeFormat("en-CA");

const tomorrow = () => {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + 1);

  return day;
};

/** Stops the checkout for a holiday or a full week, and opens it again by itself. */
export function NewOrders({ editor }: { editor: CheckoutEditor }): ReactNode {
  const { pause } = editor.settings;
  const first = tomorrow();
  const pauseUntil = (until: string | null) =>
    editor.change((settings) => ({ ...settings, pause: { until } }));

  return (
    <Section
      title="New Orders"
      note={
        pause
          ? "Paused. A Shopper can look around, but cannot pay."
          : "Open. Turn it off for a holiday."
      }
      action={
        <Switch
          aria-label="The shop takes new Orders"
          checked={pause === null}
          onCheckedChange={(isOpen) =>
            isOpen ? editor.change((settings) => ({ ...settings, pause: null })) : pauseUntil(null)
          }
        />
      }
    >
      {pause && (
        <div className="grid items-center gap-x-4 gap-y-2 px-6 py-4 md:grid-cols-[minmax(0,1fr)_14rem]">
          <Text size="small" className="text-ui-fg-subtle text-pretty">
            {pause.until
              ? `The checkout opens again by itself on ${formatDay(pause.until)}.`
              : "The checkout stays closed until you turn it on. Choose a day to open it by itself."}
          </Text>
          <DatePicker
            size="small"
            aria-label="First day with new Orders"
            minValue={first}
            // Midnight here, because the field shows the day of this clock.
            value={pause.until ? new Date(`${pause.until}T00:00:00`) : null}
            onChange={(day) => {
              if (!day || day >= first) {
                pauseUntil(day && localDay.format(day));
              }
            }}
          />
        </div>
      )}
    </Section>
  );
}
