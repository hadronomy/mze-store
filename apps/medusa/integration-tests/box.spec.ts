import { boxOf, weightOf } from "../src/admin/lib/box";
import type { OrderToPack, ParcelsResponse } from "~/parcels/types";

const orderWith = (order_id: string, order: Partial<OrderToPack> = {}): OrderToPack => ({
  order_id,
  order_number: 100_000,
  placed_at: "2027-01-02T09:00:00.000Z",
  email: "ivan@example.com",
  is_shipping_paid: false,
  receiver: {
    name: "Iván Ruiz",
    street: "Camino del Sol 3",
    address: ["Camino del Sol 3", "35600 Puerto del Rosario"],
    city: "Puerto del Rosario",
    postal_code: "35600",
    phone: null,
  },
  proposal: null,
  lines: [],
  weight: null,
  is_rest: false,
  ...order,
});

const shelf = (...to_pack: ReadonlyArray<OrderToPack>): ParcelsResponse => ({
  to_pack,
  packed: [],
  on_the_way: [],
});

const open = orderWith("open");
const { receiver } = open;

describe("the box on the packing table", () => {
  it("offers what else waits for the same person, and joins nothing by itself", () => {
    const board = shelf(
      open,
      orderWith("more"),
      orderWith("other", { email: "marta@example.com" }),
      orderWith("forgotten", { email: null }),
    );
    const box = boxOf(board, open, { joined: [] });

    expect(box.offers.map(({ order }) => order.order_id)).toEqual(["more"]);
    expect(box.orderIds).toEqual(["open"]);
    expect(boxOf(board, orderWith("forgotten", { email: null }), { joined: [] }).offers).toEqual(
      [],
    );
  });

  it("knows one address in two ways of writing", () => {
    const more = orderWith("more", {
      receiver: {
        ...receiver,
        name: "IVAN RUIZ",
        address: ["camino del sol, 3", "35600 Puerto del Rosario"],
      },
    });

    expect(boxOf(shelf(open, more), open, { joined: [] }).offers).toMatchObject([
      { isSamePlace: true },
    ]);
    expect(boxOf(shelf(open, more), open, { joined: ["more"] })).toMatchObject({
      places: [{ order_id: "open" }],
      orderIds: ["open", "more"],
    });
  });

  it("waits for an address when there are two, and puts that Order first", () => {
    const more = orderWith("more", {
      is_shipping_paid: true,
      receiver: { ...receiver, address: ["Calle del Mar 7", "35500 Arrecife"] },
    });
    const board = shelf(orderWith("open", { is_shipping_paid: true }), more);
    const [first = open] = board.to_pack;
    const joined = ["more"];

    expect(boxOf(board, first, { joined })).toMatchObject({
      places: [{ order_id: "open" }, { order_id: "more" }],
      addressed: undefined,
      orderIds: undefined,
      isShippingPaidTwice: true,
    });
    expect(boxOf(board, first, { joined, addressOf: "more" }).orderIds).toEqual(["more", "open"]);
  });

  it("forgets an Order that somebody else packed meanwhile", () => {
    expect(boxOf(shelf(open), open, { joined: ["gone"] }).orderIds).toEqual(["open"]);
  });
});

describe("the weight of a Parcel", () => {
  it("is the sum of its Orders, and unknown when one of them is", () => {
    const light = orderWith("one", { weight: 300 });
    const heavy = orderWith("two", { weight: 1100 });

    expect(weightOf([light, heavy])).toBe(1400);
    expect(weightOf([light, orderWith("three")])).toBeNull();
  });
});
