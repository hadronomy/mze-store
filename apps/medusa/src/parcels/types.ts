import type { Carriers } from "@mze-store/carriers";
import type { CarrierId } from "./known";

/** Where a Parcel goes. An old Order can have forgotten its buyer, so nothing here is sure. */
export interface Receiver {
  readonly name: string;
  /** The street, and then the postal code with the city. */
  readonly address: ReadonlyArray<string>;
  readonly city: string;
  readonly postal_code: string;
  readonly phone: string | null;
}

export interface PackedLine {
  readonly id: string;
  readonly name: string;
  /** The Variant, when the Product has more than one. */
  readonly variant: string | null;
  readonly picture: string | null;
  readonly quantity: number;
}

/** A paid Order, with what the shop still has to send of it. */
export interface OrderToPack {
  readonly order_id: string;
  readonly order_number: number;
  readonly placed_at: string;
  readonly receiver: Receiver;
  readonly lines: ReadonlyArray<PackedLine>;
  /** Another Parcel of this Order exists already. */
  readonly is_rest: boolean;
}

/** What the sticker on the box says. */
export interface Label {
  /** Nothing when somebody wrote the number without the page of a Carrier. */
  readonly carrier: CarrierId | null;
  readonly number: string;
  readonly page: string | null;
}

/** A Parcel for a Carrier. Dates are ISO strings. */
export interface ParcelToSend {
  readonly id: string;
  readonly order_id: string;
  readonly order_number: number;
  readonly receiver: Receiver;
  readonly things: number;
  readonly label: Label | null;
  readonly packed_at: string;
  readonly taken_at: string | null;
  readonly delivered_at: string | null;
}

export interface ParcelsResponse {
  /** The Order that waits longest comes first, in each of the three. */
  readonly to_pack: ReadonlyArray<OrderToPack>;
  readonly packed: ReadonlyArray<ParcelToSend>;
  readonly on_the_way: ReadonlyArray<ParcelToSend>;
}

export interface OrderParcelsResponse {
  /** A Shopper who collects their Order in the shop has no Carrier. */
  readonly is_delivery: boolean;
  readonly to_pack: OrderToPack | null;
  readonly parcels: ReadonlyArray<ParcelToSend>;
}

/** How many of the last Parcels each Carrier brought. */
export type UsedCarriers = Carriers.Used<CarrierId>;

export interface CarriersResponse {
  readonly used: UsedCarriers;
}
