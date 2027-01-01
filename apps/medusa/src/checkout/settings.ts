import { z } from "@medusajs/framework/zod";
import { provinceCodeSchema, provinceOfPostalCode, provinces } from "@mze-store/territory/spain";
import type { ProvinceCode } from "@mze-store/territory/spain";
import type { Taxes } from "@mze-store/catalog";

/**
 * What an Operator decides about the checkout, and what follows from it.
 *
 * The admin page and the server share this file. The page can therefore show
 * what a Shopper gets before anything is saved, and the server refuses exactly
 * what the page warns about.
 */

/** Euros with the tax inside, in whole cents. */
const Money = z
  .number()
  .min(0)
  .max(10_000)
  .refine((amount) => Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6, {
    message: "A price has two decimals at most.",
  });

const Name = z.string().trim().min(1).max(80);

const RateSchema = z.strictObject({
  /** Absent until the first save. */
  id: z.string().optional(),
  /** What a Shopper reads. */
  name: Name,
  price: Money,
  /** Free from this amount of Products. */
  free_from: Money.positive().nullable(),
  /** Came with the shop, and no Operator confirmed it. */
  is_example: z.boolean(),
});

const ZoneSchema = z.strictObject({
  /** Absent until the first save. */
  id: z.string().optional(),
  name: Name,
  provinces: z.array(provinceCodeSchema),
  rates: z.array(RateSchema),
});

const PickupSchema = z.strictObject({
  is_offered: z.boolean(),
  /** What a Shopper reads. */
  name: Name,
  address: z
    .strictObject({
      street: Name,
      postal_code: z.string().regex(/^\d{5}$/u, "A postal code has five digits."),
      city: Name,
    })
    .nullable(),
  /** In the words of the shop, one line for each entry. The emails show it as it is. */
  opening_hours: z.string().trim().max(300),
});

export const PauseSchema = z.strictObject({
  /** The first day with Orders again. Nothing when an Operator ends the pause. */
  until: z.iso.date().nullable(),
});

export const CheckoutSettingsSchema = z.strictObject({
  zones: z.array(ZoneSchema),
  /** Absent when the shop has no pickup at all. */
  pickup: PickupSchema.nullable(),
  /** While there is one, no Shopper can start a payment. */
  pause: PauseSchema.nullable(),
});

export type Rate = z.infer<typeof RateSchema>;
export type Zone = z.infer<typeof ZoneSchema>;
export type Pickup = z.infer<typeof PickupSchema>;
export type Pause = z.infer<typeof PauseSchema>;
export type CheckoutSettings = z.infer<typeof CheckoutSettingsSchema>;

/** The tax of a delivery to one Province. */
export interface ProvinceTax {
  readonly province: ProvinceCode;
  /** As the Operator calls it, such as “IGIC tipo general”. */
  readonly name: string;
  readonly percent: number;
}

/** A Province for which Odoo has no tax that the shop can use. */
export interface UntaxedProvince {
  readonly province: ProvinceCode;
  readonly reason: Taxes.Untaxed["reason"];
}

/** What the page of the checkout reads, and gets back after a save. */
export interface CheckoutSettingsResponse {
  /** Changes with everything below. A save names it, so it never overwrites the work of another Operator. */
  readonly revision: string;
  readonly currency_code: string;
  readonly settings: CheckoutSettings;
  /** The tax of a delivery, for every Province. */
  readonly taxes: ReadonlyArray<ProvinceTax>;
  readonly untaxed: ReadonlyArray<UntaxedProvince>;
  /** Who can collect an Order in the shop. */
  readonly pickup_provinces: ReadonlyArray<ProvinceCode>;
  /** Shipping Options with rules that the page cannot show, by name. */
  readonly other_options: ReadonlyArray<string>;
}

/** Medusa stores a price without tax. Six decimals bring the price with tax back to the cent. */
export const withoutTax = (price: number, percent: number): number =>
  Number((price / (1 + percent / 100)).toFixed(6));

export const withTax = (stored: number, percent: number): number =>
  Number((stored * (1 + percent / 100)).toFixed(2));

const NAMES = new Map<string, string>(provinces.map(({ code, name }) => [code, name]));
export const provinceName = (code: ProvinceCode): string => NAMES.get(code) ?? code;

const listed = new Intl.ListFormat("en", { type: "conjunction" });
export const provinceNames = (codes: ReadonlyArray<ProvinceCode>): string =>
  listed.format(codes.map(provinceName).toSorted((one, other) => one.localeCompare(other, "es")));

/**
 * Provinces in the words of an Operator: a whole zone by its name, and a part of
 * one by its Provinces. Where the shop does not deliver, there is nothing to say.
 */
export const placesOf = (
  zones: ReadonlyArray<Pick<Zone, "name" | "provinces">>,
  codes: ReadonlyArray<ProvinceCode>,
): ReadonlyArray<string> =>
  zones.flatMap(({ name, provinces: inside }) => {
    const part = inside.filter((code) => codes.includes(code));
    if (part.length === 0) {
      return [];
    }
    if (part.length === inside.length) {
      return [name];
    }

    return part.length > 4 ? [`${part.length} Provinces of ${name}`] : [provinceNames(part)];
  });

/** Odoo has a tax for the Products there. */
export const canSell = (
  untaxed: ReadonlyArray<UntaxedProvince>,
  province: string | null | undefined,
): boolean =>
  !untaxed.some(({ province: code, reason }) => code === province && reason !== "no delivery tax");

/** Odoo has a tax for the Products and for the delivery there. */
export const canDeliver = (
  untaxed: ReadonlyArray<UntaxedProvince>,
  province: string | null | undefined,
): boolean => !untaxed.some(({ province: code }) => code === province);

const taxesOf = (codes: ReadonlyArray<ProvinceCode>, taxes: ReadonlyArray<ProvinceTax>) =>
  taxes.filter(({ province }) => codes.includes(province));

/** The one tax of a zone, or nothing when it has none or several. */
export function zoneTax(
  { provinces: codes }: Pick<Zone, "provinces">,
  taxes: ReadonlyArray<ProvinceTax>,
): ProvinceTax | undefined {
  const [first, ...others] = taxesOf(codes, taxes);

  return others.every(({ percent }) => percent === first?.percent) ? first : undefined;
}

/** One way to receive an Order, as the checkout offers it. */
export interface Offer {
  readonly name: string;
  readonly price: number;
  /** How much more in the Cart makes it free. */
  readonly missing: number | undefined;
  readonly is_pickup: boolean;
}

/** What the checkout offers a Shopper in a Province, with Products for `amount`. */
export function offersFor(
  { zones, pickup }: CheckoutSettings,
  province: ProvinceCode,
  amount: number,
  {
    pickup_provinces: pickupProvinces,
    untaxed,
  }: Pick<CheckoutSettingsResponse, "pickup_provinces" | "untaxed">,
): ReadonlyArray<Offer> {
  const deliveries = zones
    .filter(({ provinces: codes }) => codes.includes(province) && canDeliver(untaxed, province))
    .flatMap(({ rates }) => rates)
    .map(({ name, price, free_from: from }) => ({
      name,
      price: from !== null && amount >= from ? 0 : price,
      missing: from !== null && amount < from ? Number((from - amount).toFixed(2)) : undefined,
      is_pickup: false,
    }));

  return pickup?.is_offered && pickupProvinces.includes(province) && canSell(untaxed, province)
    ? [...deliveries, { name: pickup.name, price: 0, missing: undefined, is_pickup: true }]
    : deliveries;
}

const shopDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Atlantic/Canary" });

/** The calendar day in the shop, as `2027-01-07`. */
export const dayInShop = (now: Date): string => shopDay.format(now);

export const isPausedOn = (pause: Pause | null, day: string): pause is Pause =>
  pause !== null && (pause.until === null || day < pause.until);

/** Everything that keeps these settings from being saved, in sentences for an Operator. */
export function problemsOf(
  { zones, pickup }: CheckoutSettings,
  taxes: ReadonlyArray<ProvinceTax>,
): ReadonlyArray<string> {
  const names = zones.map(({ name }) => name.trim().toLowerCase());
  const address = pickup?.address;

  return [
    ...zones.flatMap(({ name: written, provinces: codes, rates }, index) => {
      const isNameless = written.trim() === "";
      const name = isNameless ? "The new zone" : written;

      return [
        ...(isNameless ? ["A zone needs a name."] : []),
        ...(!isNameless && names.indexOf(written.trim().toLowerCase()) < index
          ? [`Two zones have the name ${name}.`]
          : []),
        ...(rates.some((rate) => rate.name.trim() === "")
          ? [`${name} needs the text that a Shopper reads.`]
          : []),
        ...(codes.length === 0 ? [`${name} has no Province.`] : []),
        ...(rates.length === 0 ? [`${name} has no delivery price.`] : []),
        ...(codes.length > 0 && !zoneTax({ provinces: codes }, taxes)
          ? [`${name} has Provinces with different taxes. One price needs one tax.`]
          : []),
      ];
    }),
    ...(pickup?.name.trim() === "" ? ["The pickup needs the text that a Shopper reads."] : []),
    ...(address && [address.street, address.city].some((text) => text.trim() === "")
      ? ["The address of the shop needs a street and a city."]
      : []),
    ...(address && !provinceOfPostalCode(address.postal_code)
      ? ["The address of the shop needs a postal code with five digits."]
      : []),
    ...provinces.flatMap(({ code, name }) => {
      const inside = zones.filter(({ provinces: codes }) => codes.includes(code));

      return inside.length > 1
        ? [`${name} is in ${listed.format(inside.map((zone) => zone.name))}. It needs one zone.`]
        : [];
    }),
  ];
}
