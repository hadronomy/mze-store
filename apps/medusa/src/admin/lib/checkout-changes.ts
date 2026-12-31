import { provinces } from "@mze-store/territory/spain";
import { provinceNames } from "../../checkout/settings";
import type { CheckoutSettings, Pause, Pickup, Zone } from "../../checkout/settings";
import { formatDay, plural } from "./format";
import type { Money } from "./format";

/** One line of the save bar. */
export interface Change {
  readonly what: string;
  readonly before?: string;
  readonly after: string;
}

const changed = (what: string, before: string, after: string): ReadonlyArray<Change> =>
  before === after ? [] : [{ what, before, after }];

const zoneOf = (zones: ReadonlyArray<Zone>, code: Zone["provinces"][number]) =>
  zones.find(({ provinces: codes }) => codes.includes(code));

/** Up to three Provinces by name, and more of them as a number. */
const some = (codes: Zone["provinces"]) =>
  codes.length > 3 ? plural(codes.length, "Province") : provinceNames(codes);

/** Every Province that moves, together with the others that go the same way. */
function moves(before: ReadonlyArray<Zone>, after: ReadonlyArray<Zone>): ReadonlyArray<Change> {
  const ways = new Map<string, { from: string; to: string; codes: Zone["provinces"] }>();
  for (const { code } of provinces) {
    const [from, to] = [zoneOf(before, code), zoneOf(after, code)];
    // A renamed zone keeps its Provinces, so its id decides, and its name for a new one.
    if ((from?.id ?? from?.name) !== (to?.id ?? to?.name)) {
      const names = { from: from?.name ?? "No delivery", to: to?.name ?? "No delivery" };
      const way = ways.get(`${names.from}\n${names.to}`) ?? { ...names, codes: [] };
      ways.set(`${names.from}\n${names.to}`, { ...way, codes: [...way.codes, code] });
    }
  }

  return [...ways.values()].map(({ from, to, codes }) => ({
    what: some(codes),
    before: from,
    after: to || "a zone without a name",
  }));
}

function zoneChanges(before: Zone, after: Zone, money: Money): ReadonlyArray<Change> {
  const free = (from: number | null) => (from === null ? "never" : money(from));

  return [
    ...changed("Zone", before.name, after.name),
    ...after.rates.flatMap((rate) => {
      const earlier = before.rates.find(({ id }) => id === rate.id);
      const what = after.rates.length > 1 ? `${after.name}, ${rate.name}` : after.name;

      return earlier
        ? [
            ...changed(`${after.name} in the checkout`, earlier.name, rate.name),
            ...changed(`${what} delivery`, money(earlier.price), money(rate.price)),
            ...changed(`${what} free from`, free(earlier.free_from), free(rate.free_from)),
          ]
        : [{ what: `${what} delivery`, after: money(rate.price) }];
    }),
  ];
}

const examples = ({ zones }: CheckoutSettings) =>
  zones.flatMap(({ rates }) => rates).filter(({ is_example: isExample }) => isExample).length;

const onOff = (isOn: boolean) => (isOn ? "on" : "off");
const written = (address: Pickup["address"]) =>
  address
    ? [address.street, `${address.postal_code} ${address.city}`.trim()].filter(Boolean).join(", ")
    : "none";
const hours = (text: string) => text.trim().replaceAll("\n", "; ") || "none";
const orders = (pause: Pause | null) => {
  if (pause === null) {
    return "open";
  }

  return pause.until ? `paused until ${formatDay(pause.until)}` : "paused";
};

/** Says what a save would change, in the words of the page. */
export function changesBetween(
  before: CheckoutSettings,
  after: CheckoutSettings,
  money: Money,
): ReadonlyArray<Change> {
  const kept = after.zones.flatMap((zone) => {
    const earlier = before.zones.find(({ id }) => id === zone.id && id !== undefined);

    return earlier ? [{ earlier, zone }] : [];
  });
  const lines = [
    ...before.zones
      .filter(({ id }) => !after.zones.some((zone) => zone.id === id))
      .map(({ name }) => ({ what: name, after: "deleted" })),
    ...after.zones
      .filter(({ id }) => id === undefined)
      .map(({ name, rates }) => ({
        what: name || "New zone",
        after: rates[0] ? `new, ${money(rates[0].price)}` : "new",
      })),
    ...moves(before.zones, after.zones),
    ...kept.flatMap(({ earlier, zone }) => zoneChanges(earlier, zone, money)),
    ...(before.pickup && after.pickup
      ? [
          ...changed(
            "Collect in the shop",
            onOff(before.pickup.is_offered),
            onOff(after.pickup.is_offered),
          ),
          ...changed("Pickup in the checkout", before.pickup.name, after.pickup.name),
          ...changed("Address", written(before.pickup.address), written(after.pickup.address)),
          ...changed(
            "Opening hours",
            hours(before.pickup.opening_hours),
            hours(after.pickup.opening_hours),
          ),
        ]
      : []),
    ...changed("New Orders", orders(before.pause), orders(after.pause)),
  ];

  // A new price is a confirmation too, so this line stands only when it is the only news.
  return lines.length === 0 && examples(after) < examples(before)
    ? [{ what: "Delivery prices", after: "confirmed" }]
    : lines;
}
