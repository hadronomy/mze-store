import { Label, Switch, Text, Textarea } from "@medusajs/ui";
import type { ReactNode } from "react";
import { provinceNames } from "../../../checkout/settings";
import type { Pickup as PickupSettings } from "../../../checkout/settings";
import type { CheckoutEditor } from "../../lib/checkout";
import { Field } from "./field";
import { Section } from "../section";

export const SHOP_STREET = "shop-street";
const SHOP_HOURS = "shop-hours";

const NO_ADDRESS = { street: "", postal_code: "", city: "" };

/** An address with nothing in it is no address. */
const addressWith = (
  before: PickupSettings["address"],
  part: Partial<typeof NO_ADDRESS>,
): PickupSettings["address"] => {
  const address = { ...(before ?? NO_ADDRESS), ...part };

  return Object.values(address).some((text) => text.trim() !== "") ? address : null;
};

/** Where and when a Shopper can collect an Order. */
export function Pickup({ editor }: { editor: CheckoutEditor }): ReactNode {
  const { pickup } = editor.settings;
  if (!pickup) {
    return null;
  }
  const change = (part: Partial<PickupSettings>) =>
    editor.change((settings) => ({
      ...settings,
      pickup: settings.pickup && { ...settings.pickup, ...part },
    }));
  const address = pickup.address ?? NO_ADDRESS;

  return (
    <Section
      title="Collect in the shop"
      note={`Free, for Shoppers in ${provinceNames(editor.base.pickup_provinces)}.`}
      action={
        <Switch
          aria-label="Shoppers can collect in the shop"
          checked={pickup.is_offered}
          onCheckedChange={(isOffered) => change({ is_offered: isOffered })}
        />
      }
    >
      <div className="grid gap-4 px-6 py-4 md:grid-cols-[8rem_minmax(0,1fr)]">
        <Field
          className="md:col-span-2"
          label="What a Shopper reads"
          value={pickup.name}
          onChange={(name) => change({ name })}
        />
        <Field
          className="md:col-span-2"
          id={SHOP_STREET}
          label="Street and number"
          value={address.street}
          onChange={(street) => change({ address: addressWith(pickup.address, { street }) })}
        />
        <Field
          label="Postal code"
          isNumber
          value={address.postal_code}
          onChange={(code) =>
            change({ address: addressWith(pickup.address, { postal_code: code.trim() }) })
          }
        />
        <Field
          label="City"
          value={address.city}
          onChange={(city) => change({ address: addressWith(pickup.address, { city }) })}
        />
        <div className="md:col-span-2">
          <Label size="small" weight="plus" htmlFor={SHOP_HOURS}>
            Opening hours
          </Label>
          <Textarea
            id={SHOP_HOURS}
            rows={3}
            maxLength={300}
            className="mt-1.5"
            placeholder={"Lunes a viernes, 9:00 a 20:00\nSábados, 9:00 a 14:00"}
            value={pickup.opening_hours}
            onChange={({ target }) => change({ opening_hours: target.value })}
          />
          <Text size="small" className="text-ui-fg-subtle mt-1.5">
            The emails show the address and these lines as you write them.
          </Text>
        </div>
      </div>
    </Section>
  );
}
