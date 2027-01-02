import type { Carriers, Parcel } from "@mze-store/carriers";
import type { CarrierId } from "./known";

/** Who brings the Parcels to a place, as an Operator chose it in Settings › Carriers. */
export interface Proposal {
  readonly carrier: CarrierId;
  /** The Carrier Service, with the name that the company uses. */
  readonly service: string;
  /** The code of that service. */
  readonly code: string;
  /** The delivery zone that it is for. */
  readonly zone: string;
}

/** Where a Parcel goes. An old Order can have forgotten its buyer, so nothing here is sure. */
export interface Receiver {
  readonly name: string;
  /** The street and everything else until the door, on one line. */
  readonly street: string;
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
  /** Two Orders with the same email are of the same person, and can share a Parcel. */
  readonly email: string | null;
  readonly is_shipping_paid: boolean;
  readonly receiver: Receiver;
  /** Nothing when nobody chose a Carrier for that place. */
  readonly proposal: Proposal | null;
  readonly lines: ReadonlyArray<PackedLine>;
  /** The grams of what is left to send. Nothing when one of the Products has no weight. */
  readonly weight: number | null;
  /** Another Parcel of this Order exists already. */
  readonly is_rest: boolean;
}

/** What the sticker on the box says. */
export interface Label {
  /** Nothing when somebody wrote the number without the page of a Carrier. */
  readonly carrier: CarrierId | null;
  readonly number: string;
  readonly page: string | null;
  /** When the shop asked the Carrier for it, and so can print it. Nothing for a sticker of a person. */
  readonly made: {
    readonly service: string;
    /** The code of that service. */
    readonly code: string;
    /** The grams of each box. */
    readonly boxes: ReadonlyArray<number>;
  } | null;
}

/** An Order inside a Parcel: all of it, or the part that is there. */
export interface PackedOrder {
  readonly order_id: string;
  readonly order_number: number;
  readonly things: number;
}

/** A Parcel for a Carrier. Dates are ISO strings. */
export interface ParcelToSend {
  readonly id: string;
  /** More than one when an Operator joined the Orders of one person. */
  readonly orders: readonly [PackedOrder, ...ReadonlyArray<PackedOrder>];
  readonly email: string | null;
  readonly receiver: Receiver;
  readonly proposal: Proposal | null;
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

/** Why a Carrier did not do what the shop asked about a Parcel. `about` has what it means. */
export type No =
  /** It does not accept the account, or what the contract has. */
  | { readonly _tag: "Refused"; readonly said: string; readonly about: ReadonlyArray<string> }
  /** It does not accept this Parcel. */
  | { readonly _tag: "Declined"; readonly said: string; readonly about: ReadonlyArray<Parcel.Part> }
  /** Nobody knows if it did it. */
  | { readonly _tag: "NoAnswer"; readonly why: string };

/** A Carrier that makes labels for the shop, and the services that its contract has. */
export interface Maker {
  readonly carrier: CarrierId;
  readonly services: ReadonlyArray<string>;
}

/** What came of a Parcel that somebody packed, or of its new label. */
export interface PackedResponse extends ParcelsResponse {
  /** Nothing when nobody packed anything. */
  readonly parcel_id: string | null;
  /** Why the Carrier made no label. Then everything stays as it was. */
  readonly no: No | null;
  /** Why the Carrier still has an old label of this Parcel. */
  readonly kept: No | null;
}

export interface UnpackedResponse extends ParcelsResponse {
  /** Why the Carrier still has the label. The Parcel is unpacked all the same. */
  readonly kept: No | null;
}

export interface OrderParcelsResponse {
  /** A Shopper who collects their Order in the shop has no Carrier. */
  readonly is_delivery: boolean;
  readonly parcels: ReadonlyArray<ParcelToSend>;
}

/** How many of the last Parcels each Carrier brought. */
export type UsedCarriers = Carriers.Used<CarrierId>;

export interface CarriersResponse {
  readonly used: UsedCarriers;
  /** Who can make a label for the shop now. */
  readonly makers: ReadonlyArray<Maker>;
  /** The postal code of the shop. */
  readonly sends_from: string;
}
