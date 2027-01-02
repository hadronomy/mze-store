import { daysFor, formatSpan, formatWhen } from "~/admin/lib/days";
import { storyOf } from "~/admin/lib/parcel-story";
import type { ParcelToSend } from "~/parcels/types";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** A Friday at noon, in the clock of whoever runs the test. */
const NOW = new Date(2027, 0, 8, 12, 0).getTime();
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const parcelWith = (parcel: Partial<ParcelToSend>): ParcelToSend => ({
  id: "ful_1",
  orders: [{ order_id: "order_1", order_number: 482_913, things: 2 }],
  email: "marta@example.com",
  receiver: {
    name: "Marta",
    street: "",
    address: [],
    city: "Arrecife",
    postal_code: "35500",
    phone: null,
  },
  proposal: null,
  label: { carrier: "correos-express", number: "3230000082990800", page: null, made: null },
  packed_at: ago(3 * DAY),
  taken_at: null,
  delivered_at: null,
  ...parcel,
});

describe("the days of a Parcel", () => {
  it("starts on the day of the first step, and keeps one day after the last", () => {
    const { days } = daysFor(NOW - 3 * DAY, NOW, NOW, { min: 4, max: 10 });

    expect(days.map(({ name }) => name)).toEqual(["Tue 5", "Wed 6", "Thu 7", "Fri 8", "Sat 9"]);
    expect(days.filter(({ isToday }) => isToday)).toHaveLength(1);
  });

  it("puts noon in the middle of its day", () => {
    const { days, percent } = daysFor(NOW, NOW, NOW, { min: 4, max: 10 });

    expect(days).toHaveLength(4);
    expect(percent(NOW)).toBeCloseTo(12.5);
  });

  it("lets the oldest days go, and keeps an older moment at the edge", () => {
    const { days, percent, covers } = daysFor(NOW - 30 * DAY, NOW, NOW, { min: 4, max: 10 });

    expect(days).toHaveLength(10);
    expect(days.at(-1)?.name).toBe("Sat 9");
    expect(percent(NOW - 30 * DAY)).toBe(0);
    expect(covers(NOW - 30 * DAY)).toBe(false);
    expect(covers(NOW)).toBe(true);
  });

  it("says a span as a person says it", () => {
    expect(formatSpan(10 * 60 * 1000)).toBe("1 hour");
    expect(formatSpan(2 * DAY + 18 * HOUR)).toBe("2 days and 18 hours");
    expect(formatSpan(9 * DAY + 5 * HOUR)).toBe("9 days");
  });

  it("names the near days, and dates the others", () => {
    expect(formatWhen(ago(HOUR), NOW)).toMatch(/^today at /u);
    expect(formatWhen(ago(DAY), NOW)).toMatch(/^yesterday at /u);
    expect(formatWhen(ago(2 * DAY), NOW)).toMatch(/^on Wednesday at /u);
    expect(formatWhen(ago(20 * DAY), NOW)).toBe("on Dec 19");
  });
});

describe("the story of a Parcel", () => {
  it("waits in the shop until the Carrier takes it", () => {
    const { title, note, steps, takenAt } = storyOf(parcelWith({}), NOW);

    expect(title).toBe("Packed");
    expect(note).toMatch(/^Waiting for Correos Express since Tuesday at /u);
    expect(steps).toHaveLength(1);
    expect(takenAt).toBeUndefined();
  });

  it("is on its way to a place, or only on its way when nobody knows the place", () => {
    const taken_at = ago(2 * DAY);
    const { receiver } = parcelWith({});

    expect(storyOf(parcelWith({ taken_at }), NOW).title).toBe("On its way to Arrecife");
    expect(storyOf(parcelWith({ taken_at, receiver: { ...receiver, city: "" } }), NOW).title).toBe(
      "On its way",
    );
  });

  it("says how long the Carrier had it", () => {
    const parcel = parcelWith({ taken_at: ago(2 * DAY), delivered_at: ago(0) });
    const { note, steps, isDelivered } = storyOf(parcel, NOW);

    expect(note).toBe("2 days after Correos Express took it.");
    expect(steps.map(({ title }) => title)).toEqual([
      "Packed",
      "Correos Express took it",
      "Delivered",
    ]);
    expect(isDelivered).toBe(true);
  });

  it("names no Carrier when the label has none", () => {
    expect(storyOf(parcelWith({ label: null, taken_at: ago(DAY) }), NOW).note).toMatch(
      /^The Carrier took it yesterday at /u,
    );
  });
});
