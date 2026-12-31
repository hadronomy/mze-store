import { Button, Checkbox, Container, Heading, Label, Tabs, Text, clx } from "@medusajs/ui";
import { provinces } from "@mze-store/territory/spain";
import type { ProvinceCode } from "@mze-store/territory/spain";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { provinceName, zoneTax } from "../../../checkout/settings";
import type { Zone } from "../../../checkout/settings";
import { withProvinces, withRate, withZone } from "../../lib/checkout";
import type { CheckoutEditor } from "../../lib/checkout";
import { PRESS } from "../catalog/motion";
import { Prices, someProvinces } from "./delivery";
import { Field } from "./field";
import { SpainMap } from "./spain-map";
import { ZoneKey } from "./zone-color";

const BY_NAME = provinces.toSorted((one, other) => one.name.localeCompare(other.name, "es"));

interface ZoneEditorProps {
  readonly zone: Zone;
  readonly index: number;
  readonly editor: CheckoutEditor;
  /** A Province that the Operator just changed. */
  readonly onPick: (code: ProvinceCode) => void;
  readonly onClose: () => void;
}

/** One zone in the place of all of them: its names, its prices, and its Provinces on a large map. */
export function ZoneEditor({ zone, index, editor, onPick, onClose }: ZoneEditorProps): ReactNode {
  const { zones } = editor.settings;
  const [refused, setRefused] = useState<ProvinceCode>();
  const title = useRef<HTMLDivElement>(null);
  // The button that opened this is gone, and the keyboard needs a place to go on from.
  useEffect(() => title.current?.focus(), []);
  const own = zoneTax(zone, editor.base.taxes);
  const taxOf = (code: ProvinceCode) => editor.base.taxes.find(({ province }) => province === code);

  const toggle = (code: ProvinceCode) => {
    if (zone.provinces.includes(code)) {
      setRefused(undefined);
      onPick(code);
      editor.change(
        withZone(index, (current) => ({
          ...current,
          provinces: current.provinces.filter((kept) => kept !== code),
        })),
      );
    } else if (zone.provinces.length > 0 && taxOf(code)?.percent !== own?.percent) {
      setRefused(code);
    } else {
      setRefused(undefined);
      onPick(code);
      editor.change(withProvinces(index, [code]));
    }
  };

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-4 px-6 py-4">
        <div ref={title} tabIndex={-1} className="flex min-w-0 items-center gap-3 outline-none">
          <ZoneKey index={index} />
          <Heading level="h2" className="truncate">
            {zone.name || "New zone"}
          </Heading>
        </div>
        <Button size="small" variant="secondary" className={PRESS} onClick={onClose}>
          Done
        </Button>
      </div>

      <div className="grid gap-4 px-6 py-4 md:grid-cols-2">
        <Field
          label="Name of the zone"
          value={zone.name}
          onChange={(name) => editor.change(withZone(index, (current) => ({ ...current, name })))}
        />
        {zone.rates.map((rate, place) => (
          <Field
            key={rate.id ?? place}
            label="What a Shopper reads"
            value={rate.name}
            onChange={(name) => editor.change(withRate(index, place, { name }))}
          />
        ))}
        <div className="grid grid-cols-2 gap-4 md:col-span-2">
          {zone.rates.map((rate, place) => (
            <Prices
              key={rate.id ?? place}
              zone={zone}
              index={index}
              place={place}
              editor={editor}
              isAlone
            />
          ))}
        </div>
      </div>

      <Tabs defaultValue="map">
        {/* Room for the longer text, so the map stays still below the pointer. */}
        <div className="flex min-h-[4.5rem] items-start justify-between gap-4 px-6 pt-4">
          <Text size="small" role="status" className="text-ui-fg-subtle mt-1 text-pretty">
            {refused ? (
              <>
                <span className="text-ui-fg-base font-medium">
                  {provinceName(refused)} stays out of this zone.
                </span>{" "}
                It pays {taxOf(refused)?.name} {taxOf(refused)?.percent} %, and this zone pays{" "}
                {own?.name} {own?.percent} %. One zone has one price, so it needs one tax.
              </>
            ) : (
              "Choose a Province to add it or to take it out."
            )}
          </Text>
          <Tabs.List>
            <Tabs.Trigger value="map">Map</Tabs.Trigger>
            <Tabs.Trigger value="list">List</Tabs.Trigger>
          </Tabs.List>
        </div>
        <Tabs.Content value="map" className="px-6 py-4">
          <div className="mx-auto max-w-[36rem]">
            <SpainMap zones={zones} focus={index} onPick={toggle} />
          </div>
        </Tabs.Content>
        <Tabs.Content value="list" className="px-6 py-4">
          <ul className="columns-2 gap-x-6 md:columns-3">
            {BY_NAME.map(({ code, name }) => (
              <li key={code} className="flex break-inside-avoid items-center gap-2 py-1">
                <Checkbox
                  id={`${code}-in-zone`}
                  checked={zone.provinces.includes(code)}
                  onCheckedChange={() => toggle(code)}
                />
                <Label size="small" htmlFor={`${code}-in-zone`} className="min-w-0 truncate">
                  {name}
                </Label>
                <ZoneKey index={zones.findIndex(({ provinces: codes }) => codes.includes(code))} />
              </li>
            ))}
          </ul>
        </Tabs.Content>
      </Tabs>

      <div className="flex items-center justify-between gap-4 px-6 py-4">
        <Text size="small" className="text-ui-fg-subtle text-pretty">
          {someProvinces(zone.provinces)}
        </Text>
        <Button
          size="small"
          variant="secondary"
          className={clx("shrink-0", PRESS)}
          onClick={() => {
            editor.change((settings) => ({
              ...settings,
              zones: settings.zones.filter((_, place) => place !== index),
            }));
            onClose();
          }}
        >
          Delete zone
        </Button>
      </div>
    </Container>
  );
}
