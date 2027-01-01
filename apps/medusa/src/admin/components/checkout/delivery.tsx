import { PencilSquare } from "@medusajs/icons";
import { Button, IconButton, Text, clx } from "@medusajs/ui";
import { provinces } from "@mze-store/territory/spain";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { canDeliver, provinceNames, zoneTax } from "../../../checkout/settings";
import type { Zone } from "../../../checkout/settings";
import { withRate } from "../../lib/checkout";
import type { CheckoutEditor } from "../../lib/checkout";
import { plural } from "../../lib/format";
import { PRESS } from "../catalog/motion";
import { MoneyInput } from "./money-input";
import { Section } from "../section";
import { ZoneKey } from "./zone-color";

/** On a phone the two prices go below the zone, each with its name. */
const GRID =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-x-3 px-6 md:grid-cols-[minmax(0,1fr)_7.5rem_7.5rem_2rem]";

/** The Provinces by name, or how many there are when nobody would read the names. */
export const someProvinces = (codes: Zone["provinces"]): string => {
  if (codes.length === 0) {
    return "No Province yet";
  }

  return codes.length > 4 ? plural(codes.length, "Province") : provinceNames(codes);
};

interface DeliveryProps {
  readonly editor: CheckoutEditor;
  readonly onEdit: (index: number) => void;
  /** The zone that the Operator just closed. The keyboard goes on from there. */
  readonly closed: number | undefined;
}

/** Every zone with what a delivery to it costs. */
export function Delivery({ editor, onEdit, closed }: DeliveryProps): ReactNode {
  const { zones } = editor.settings;
  const left = provinces.flatMap(({ code }) =>
    zones.some(({ provinces: codes }) => codes.includes(code)) ? [] : [code],
  );

  return (
    <Section
      title="Delivery"
      note="Type what a Shopper pays, with the tax inside."
      action={
        <Button
          size="small"
          variant="secondary"
          className={PRESS}
          onClick={() => {
            editor.change((settings) => ({
              ...settings,
              zones: [...settings.zones, newZone(settings.zones)],
            }));
            onEdit(zones.length);
          }}
        >
          New zone
        </Button>
      }
    >
      <div aria-hidden className={clx(GRID, "text-ui-fg-subtle py-2 max-md:hidden")}>
        <Text size="small">Zone</Text>
        <Text size="small" className="text-right">
          Delivery
        </Text>
        <Text size="small" className="text-right">
          Free from
        </Text>
      </div>
      {zones.map((zone, index) => (
        <ZoneRow
          key={zone.id ?? `new ${index}`}
          zone={zone}
          index={index}
          editor={editor}
          isClosed={index === closed}
          onEdit={() => onEdit(index)}
        />
      ))}
      {left.length > 0 && (
        <div className="flex items-start gap-3 px-6 py-4">
          <span className="mt-[5px]">
            <ZoneKey index={-1} />
          </span>
          <div className="min-w-0">
            <Text size="small" weight="plus">
              No delivery
            </Text>
            <Text size="small" className="text-ui-fg-subtle text-pretty">
              {someProvinces(left)}
            </Text>
          </div>
        </div>
      )}
    </Section>
  );
}

/** Starts with the highest price of the shop, so nobody gives a delivery away by accident. */
const newZone = (zones: ReadonlyArray<Zone>): Zone => {
  const rates = zones.flatMap((zone) => zone.rates);

  return {
    name: "",
    provinces: [],
    rates: [
      {
        name: rates[0]?.name ?? "Envío a domicilio",
        price: Math.max(0, ...rates.map(({ price }) => price)),
        free_from: null,
        is_example: false,
      },
    ],
  };
};

interface ZoneRowProps {
  readonly zone: Zone;
  readonly index: number;
  readonly editor: CheckoutEditor;
  readonly isClosed: boolean;
  readonly onEdit: () => void;
}

function ZoneRow({ zone, index, editor, isClosed, onEdit }: ZoneRowProps): ReactNode {
  const { name, provinces: codes, rates } = zone;
  const tax = zoneTax(zone, editor.base.taxes);
  const untaxed = codes.filter((code) => !canDeliver(editor.base.untaxed, code));
  const isUntaxed = codes.length > 0 && untaxed.length === codes.length;

  return (
    <div className="py-4">
      <div className={clx(GRID, "gap-y-3")}>
        <div className="col-span-2 flex min-w-0 items-start gap-3 max-md:row-start-1 md:col-span-1">
          <span className="mt-[5px]">
            <ZoneKey index={index} />
          </span>
          <div className="min-w-0">
            <Text size="small" weight="plus" className="truncate">
              {name || "New zone"}
            </Text>
            <Text size="small" className="text-ui-fg-subtle text-pretty">
              {someProvinces(codes)}
              {tax && !isUntaxed && ` · ${tax.name} ${tax.percent} %`}
            </Text>
            {untaxed.length > 0 && (
              <Text size="small" className="text-ui-fg-error text-pretty">
                {isUntaxed ? "Closed" : `Closed in ${someProvinces(untaxed)}`}, because Odoo has no
                tax for it.{" "}
                <Link to="/settings/odoo" className="underline underline-offset-2">
                  See why
                </Link>
              </Text>
            )}
          </div>
        </div>
        {rates[0] ? (
          <Prices zone={zone} index={index} place={0} editor={editor} />
        ) : (
          <Text size="small" className="text-ui-fg-error col-span-2 md:text-right">
            No delivery price
          </Text>
        )}
        <IconButton
          size="small"
          autoFocus={isClosed}
          variant="transparent"
          aria-label={`Edit ${name || "the new zone"}`}
          className={clx("justify-self-end max-md:col-start-3 max-md:row-start-1", PRESS)}
          onClick={onEdit}
        >
          <PencilSquare />
        </IconButton>
      </div>
      {rates.slice(1).map((rate, further) => (
        <div key={rate.id ?? rate.name} className={clx(GRID, "mt-3")}>
          <Text size="small" className="text-ui-fg-subtle pl-[22px] max-md:col-span-3">
            {rate.name}
          </Text>
          <Prices zone={zone} index={index} place={further + 1} editor={editor} />
        </div>
      ))}
    </div>
  );
}

interface PricesProps {
  readonly zone: Zone;
  readonly index: number;
  /** Which of the prices of the zone. */
  readonly place: number;
  readonly editor: CheckoutEditor;
  /** The names stay above on a wide screen too, where no head of a table says them. */
  readonly isAlone?: boolean;
}

/** What a delivery costs, and from which amount it costs nothing. */
export function Prices({ zone, index, place, editor, isAlone = false }: PricesProps): ReactNode {
  const rate = zone.rates[place];
  const label = clx("mb-1.5", !isAlone && "md:hidden");
  const names = `${zone.name || "the new zone"}${zone.rates.length > 1 ? `, ${rate?.name}` : ""}`;

  return rate ? (
    <>
      <div>
        <Text size="small" weight="plus" aria-hidden className={label}>
          Delivery
        </Text>
        <MoneyInput
          label={`Delivery to ${names}`}
          isAlone={isAlone}
          value={rate.price}
          onChange={(price) => editor.change(withRate(index, place, { price: price ?? 0 }))}
        />
      </div>
      <div>
        <Text size="small" weight="plus" aria-hidden className={label}>
          Free from
        </Text>
        <MoneyInput
          label={`Free delivery to ${names} from`}
          isAlone={isAlone}
          empty="Never"
          value={rate.free_from}
          // Free from nothing is a price of zero, and the other field says that.
          onChange={(from) => editor.change(withRate(index, place, { free_from: from || null }))}
        />
      </div>
    </>
  ) : null;
}
