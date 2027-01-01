import { Container, Heading, Input, Text } from "@medusajs/ui";
import { provinceOfPostalCode } from "@mze-store/territory/spain";
import type { ProvinceCode } from "@mze-store/territory/spain";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { canDeliver, offersFor, provinceName, withoutTax } from "../../../checkout/settings";
import type { Offer } from "../../../checkout/settings";
import type { CheckoutEditor } from "../../lib/checkout";
import { formatDay } from "../../lib/format";
import type { Money } from "../../lib/format";
import { SpainMap } from "./spain-map";

interface ShopperViewProps {
  readonly editor: CheckoutEditor;
  /** Another map of the page is in use. */
  readonly hasMap: boolean;
  readonly province: ProvinceCode;
  readonly onProvince: (code: ProvinceCode) => void;
}

/** What the checkout offers with the prices of the page, saved or not. */
export function ShopperView({ editor, hasMap, province, onProvince }: ShopperViewProps): ReactNode {
  const { settings, base, money } = editor;
  const [typed, setTyped] = useState("");
  const [amount, setAmount] = useState(42);

  const zone = settings.zones.find(({ provinces: codes }) => codes.includes(province));
  const offers = offersFor(settings, province, amount, base);
  const paid = offers.find(({ price, is_pickup: isPickup }) => !isPickup && price > 0);
  const tax = base.taxes.find(({ province: code }) => code === province);
  const isClosed = zone !== undefined && !canDeliver(base.untaxed, province);
  const kept = paid && tax ? Number(withoutTax(paid.price, tax.percent).toFixed(2)) : 0;
  const found = provinceOfPostalCode(typed);
  // A code of another Province is old news after a click on the map.
  const postalCode = found && found.code !== province ? "" : typed;
  const isUnknown = postalCode.length === 5 && !found;

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">As a Shopper sees it</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {hasMap ? "Choose a Province, or type a postal code." : "Type a postal code."}
        </Text>
        {hasMap && (
          <div className="mt-4">
            <SpainMap zones={settings.zones} selected={province} onPick={onProvince} />
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 px-6 py-4">
        <div className="min-w-0">
          <Text size="small" weight="plus" className="truncate">
            {provinceName(province)}
          </Text>
          <Text size="small" className={isUnknown ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
            {isUnknown ? "Spain has no such postal code." : (zone?.name ?? "No delivery")}
          </Text>
        </div>
        <Input
          size="small"
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          aria-label="Postal code of the Shopper"
          placeholder="Postal code"
          className="w-28 tabular-nums"
          value={postalCode}
          onChange={({ target }) => {
            setTyped(target.value);
            const next = provinceOfPostalCode(target.value);
            if (next) {
              onProvince(next.code);
            }
          }}
        />
      </div>

      <div className="px-6 py-4">
        <CartAmount
          amount={amount}
          onChange={setAmount}
          freeFrom={zone?.rates.flatMap(({ free_from: from }) => from ?? []) ?? []}
          money={money}
        />
        <div aria-live="polite" className="mt-4 flex flex-col gap-2">
          {settings.pause && (
            <Text size="small" className="text-ui-fg-error text-pretty">
              The checkout is closed
              {settings.pause.until ? ` until ${formatDay(settings.pause.until)}` : ""}.
            </Text>
          )}
          {isClosed && (
            <Text size="small" className="text-ui-fg-error text-pretty">
              No delivery to {provinceName(province)}, because Odoo has no tax for it.
            </Text>
          )}
          {offers.length === 0 && !isClosed && (
            <Text size="small" className="text-ui-fg-subtle text-pretty">
              The checkout offers nothing. The shop does not deliver to {provinceName(province)}.
            </Text>
          )}
          {offers.map((offer, place) => (
            <OfferCard key={`${place} ${offer.name}`} offer={offer} money={money} />
          ))}
        </div>
        {paid && tax && (
          <Text size="small" className="text-ui-fg-muted mt-4 text-pretty">
            Of {money(paid.price)}, the shop keeps {money(kept)} and {money(paid.price - kept)} is{" "}
            {tax.name}.
          </Text>
        )}
      </div>
    </Container>
  );
}

const noteOf = ({ price, missing, is_pickup: isPickup }: Offer, money: Money) => {
  if (isPickup) {
    return "In the shop";
  }
  if (missing !== undefined) {
    return `Free with ${money(missing)} more`;
  }

  return price === 0 ? "To the door, and the shop pays for it" : "To the door";
};

const OfferCard = ({ offer, money }: { offer: Offer; money: Money }): ReactNode => (
  <div className="bg-ui-bg-component shadow-elevation-card-rest rounded-lg px-4 py-3">
    <div className="flex justify-between gap-4">
      <Text size="small" weight="plus" className="min-w-0 break-words">
        {offer.name}
      </Text>
      <Text size="small" weight="plus" className="shrink-0 tabular-nums">
        {offer.price === 0 ? "Free" : money(offer.price)}
      </Text>
    </div>
    <Text size="small" className="text-ui-fg-subtle tabular-nums">
      {noteOf(offer, money)}
    </Text>
  </div>
);

interface CartAmountProps {
  readonly amount: number;
  readonly onChange: (amount: number) => void;
  /** Where a delivery starts to cost nothing. */
  readonly freeFrom: ReadonlyArray<number>;
  readonly money: Money;
}

/** The middle of the thumb stops half of its width before each end of the track. */
const placeOf = (part: number) => `calc(0.5rem + (100% - 1rem) * ${part})`;

const THUMB = {
  webkit:
    "[&::-webkit-slider-thumb]:bg-ui-fg-on-color [&::-webkit-slider-thumb]:shadow-elevation-card-rest [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full",
  firefox:
    "[&::-moz-range-thumb]:bg-ui-fg-on-color [&::-moz-range-thumb]:shadow-elevation-card-rest [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0",
};

function CartAmount({ amount, onChange, freeFrom, money }: CartAmountProps): ReactNode {
  const id = useId();
  // Room for a look at what happens after the largest step.
  const max = Math.ceil(Math.max(100, amount, ...freeFrom.map((from) => from * 1.4)) / 10) * 10;

  return (
    <div>
      <div className="flex justify-between gap-4">
        <Text size="small" className="text-ui-fg-subtle" asChild>
          <label htmlFor={id}>Products in the Cart</label>
        </Text>
        <Text size="small" weight="plus" className="tabular-nums">
          {money(amount)}
        </Text>
      </div>
      <div className="relative mt-2 flex h-5 items-center">
        <span className="bg-ui-bg-switch-off absolute inset-x-0 h-1 rounded-full" />
        <span
          className="bg-ui-bg-interactive absolute left-0 h-1 rounded-full"
          style={{ width: placeOf(amount / max) }}
        />
        {freeFrom.map((from) => (
          <span
            key={from}
            className="bg-ui-tag-green-icon absolute h-3 w-0.5 -translate-x-1/2 rounded-full"
            style={{ left: placeOf(from / max) }}
          />
        ))}
        <input
          id={id}
          type="range"
          min={0}
          max={max}
          step={1}
          value={amount}
          aria-valuetext={money(amount)}
          onChange={({ target }) => onChange(target.valueAsNumber)}
          className={`focus-visible:shadow-borders-focus relative h-5 w-full cursor-pointer appearance-none rounded-full bg-transparent outline-none ${THUMB.webkit} ${THUMB.firefox}`}
        />
      </div>
    </div>
  );
}
