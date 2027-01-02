import { Array } from "effect";
import { useState } from "react";
import type { OrderToPack, ParcelsResponse, ParcelToSend, Receiver } from "../../parcels/types";

interface Choice {
  /** The Order that was open. Another one starts with an empty box. */
  readonly openId: string;
  readonly joined: ReadonlyArray<string>;
  readonly addressOf?: string;
}

const isOfSamePerson =
  ({ order_id: id, email }: OrderToPack) =>
  (other: OrderToPack | ParcelToSend) =>
    email !== null && other.email === email && !("order_id" in other && other.order_id === id);

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .replaceAll(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim()
    .toLowerCase();

/** People write one address in many ways. Capitals, accents and commas make no other place. */
const placeOf = ({ name, address }: Receiver) => plain([name, ...address].join(" "));

const isToSamePlace = (one: OrderToPack, other: OrderToPack): boolean =>
  placeOf(one.receiver) === placeOf(other.receiver);

/** What one box holds: the open Order, and more Orders of the same person when an Operator says so. */
export function boxOf(
  { to_pack: waiting, packed }: ParcelsResponse,
  open: OrderToPack,
  { joined, addressOf }: Pick<Choice, "joined" | "addressOf">,
) {
  const theirs = waiting.filter(isOfSamePerson(open));
  const inside = [
    open,
    ...theirs.filter(({ order_id: id }) => joined.includes(id)),
  ] as const satisfies ReadonlyArray<OrderToPack>;
  const places = Array.dedupeWith(inside, isToSamePlace);
  const addressed =
    places.length === 1 ? open : inside.find(({ order_id: id }) => id === addressOf);

  return {
    orders: inside,
    /** What else waits for this person, and whether it goes to the same place. */
    offers: theirs
      .filter(({ order_id: id }) => !joined.includes(id))
      .map((order) => ({
        order,
        isSamePlace: places.some((other) => isToSamePlace(order, other)),
      })),
    /** They have a box already, and somebody can open it again. */
    byTheDoor: packed.filter(isOfSamePerson(open)),
    /** One Order for each place. With more than one, an Operator has to choose. */
    places,
    addressed,
    isShippingPaidTwice: inside.filter((order) => order.is_shipping_paid).length > 1,
    /** The first one gives the address. Nothing while nobody chose it. */
    orderIds: addressed && [
      addressed.order_id,
      ...inside.flatMap(({ order_id: id }) => (id === addressed.order_id ? [] : [id])),
    ],
  };
}

/** The weight of everything in the box. Nothing when one of the Orders does not know its own. */
export const weightOf = (orders: ReadonlyArray<OrderToPack>): number | null =>
  orders.reduce<number | null>(
    (sum, { weight }) => (sum === null || weight === null ? null : sum + weight),
    0,
  );

export type Box = ReturnType<typeof useBox>;

/** The box on the packing table, and how an Operator fills it. */
export function useBox(board: ParcelsResponse, open: OrderToPack) {
  const [last, setChoice] = useState<Choice>();
  const choice: Choice =
    last?.openId === open.order_id ? last : { openId: open.order_id, joined: [] };

  return {
    ...boxOf(board, open, choice),
    join: (id: string) => setChoice({ ...choice, joined: [...choice.joined, id] }),
    takeOut: (id: string) =>
      setChoice({ openId: choice.openId, joined: choice.joined.filter((each) => each !== id) }),
    sendTo: (id: string) => setChoice({ ...choice, addressOf: id }),
  };
}
