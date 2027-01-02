import type { Order } from "~/email/order";
import { writeOnItsWay } from "~/email/on-its-way";
import type { Parcel } from "~/email/parcel";

const orderWith = (number: number, name: string): Order => ({
  id: `order_${number}`,
  email: "ivan@example.com",
  number,
  firstName: "Iván",
  placedAt: new Date(2027, 0, 2),
  currency: "eur",
  lines: [{ id: name, name, variant: undefined, quantity: 1, price: 5, picture: undefined }],
  home: [],
  delivery: { name: "Envío", price: 0, shop: undefined },
  total: 5,
  tax: { name: "IGIC", amount: 0, rate: 0 },
});

const first = orderWith(829_908, "Jabón Luna");
const second = orderWith(940_188, "Té Sonrisa");

const parcelWith = (parcel: Partial<Parcel>): Parcel => ({
  id: "ful_1",
  orders: [first],
  preparedAt: new Date(2027, 0, 3),
  shippedAt: new Date(2027, 0, 4),
  handedOverAt: undefined,
  isCancelled: false,
  home: ["Iván Ruiz", "Calle del Mar 7", "35500 Arrecife"],
  shop: undefined,
  lines: [...first.lines, ...second.lines],
  isComplete: true,
  trackingUrl: undefined,
  ...parcel,
});

const { orders } = parcelWith({ orders: [first, second] });

describe("the email of a Parcel on its way", () => {
  it.each([
    ["one Order", {}, "Tu pedido 829908 va de camino", "Tu pedido ya salió de la tienda."],
    [
      "a part of one",
      { isComplete: false },
      "Una parte de tu pedido 829908 va de camino",
      "Una parte de tu pedido ya salió de la tienda.",
    ],
    [
      "two Orders",
      { orders },
      "Tus pedidos 829908 y 940188 van de camino",
      "Tus pedidos ya salieron de la tienda, juntos en un solo paquete.",
    ],
    [
      "a part of two",
      { orders, isComplete: false },
      "Una parte de tus pedidos 829908 y 940188 va de camino",
      "Una parte de tus pedidos ya salió de la tienda, en un solo paquete.",
    ],
  ] satisfies ReadonlyArray<readonly [string, Partial<Parcel>, string, string]>)(
    "agrees with %s",
    (_, parcel, subject, lead) => {
      const { content } = writeOnItsWay(parcelWith(parcel));

      expect(content).toMatchObject({ subject, text: expect.stringContaining(lead) });
    },
  );
});
