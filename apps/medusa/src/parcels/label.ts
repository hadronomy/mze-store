import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Option, Result } from "effect";
import type { GivenParcel } from "~/carriers/labels";
import { readSender, streetOf } from "~/checkout/shop";
import { needsPapers } from "./customs";
import { Known, titleOf } from "./known";
import { parcelIdOf } from "./parts";
import type { Made } from "./parts";
import type { NewLabel, SaidLabel } from "./schema";
import type { Receiver } from "./types";

/** A label as Medusa stores it. */
export interface StoredLabel {
  readonly tracking_number: string;
  readonly tracking_url: string;
  readonly label_url: string;
}

const Others = z.object({ rows: z.array(z.object({ order_number: z.coerce.number() })) });

/**
 * Checks a label and writes the page of its Parcel.
 *
 * Two boxes never have the same number while they are on the way. When they do, somebody scanned
 * the sticker of the box beside it. The Orders inside one Parcel share its number.
 */
export async function checkLabel(
  container: MedusaContainer,
  { carrier: id, number: text }: SaidLabel,
  { postalCode, parcelId }: { readonly postalCode: string; readonly parcelId: string | null },
): Promise<StoredLabel> {
  const carrier = Option.getOrThrow(Known.find(id));
  const label = Option.gen(function* () {
    const { number } = yield* Result.getSuccess(carrier.read(text));
    const page = yield* carrier.link({ number, postalCode });

    return { tracking_number: number, tracking_url: page, label_url: "#" };
  }).pipe(
    Option.getOrThrowWith(
      () =>
        new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `${carrier.title} has no number like “${text}”.`,
        ),
    ),
  );
  const {
    rows: [other],
  } = Others.parse(
    await container.resolve(ContainerRegistrationKeys.PG_CONNECTION).raw(
      `select "order".display_id as order_number from fulfillment_label as label
       join fulfillment as parcel on parcel.id = label.fulfillment_id
       join order_fulfillment as link on link.fulfillment_id = parcel.id
       join "order" on "order".id = link.order_id
       where label.tracking_number = :number and label.deleted_at is null
         and parcel.canceled_at is null and parcel.delivered_at is null
         and ${parcelIdOf("parcel")} is distinct from cast(:parcelId as text)
       limit 1`,
      { number: label.tracking_number, parcelId },
    ),
  );
  if (other) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `The Parcel of Order ${other.order_number} has this number already. Scan the right box.`,
    );
  }

  return label;
}

/** The label that a Carrier made, as Medusa stores it. Its number is right, whatever it looks like. */
export const storedLabelOf = ({ carrier, sent }: Made, postalCode: string): StoredLabel => ({
  tracking_number: sent.number,
  tracking_url: Known.find(carrier).pipe(
    Option.flatMap(({ link }) => link({ number: sent.number, postalCode })),
    Option.getOrElse(() => "#"),
  ),
  label_url: "#",
});

/** Says to a Carrier what is in the box, where it is, and where it goes. */
export async function describeParcel(
  container: MedusaContainer,
  { carrier, service, boxes }: NewLabel,
  to: Receiver,
  orders: ReadonlyArray<number>,
): Promise<GivenParcel> {
  const shop = await readSender(container);
  const postalCode = shop?.postal_code ?? "";
  if (needsPapers(postalCode, to.postal_code)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `This Parcel needs customs papers, and the shop cannot make them yet. Make the label on the page of ${titleOf(carrier)}.`,
    );
  }
  const [first = 0, ...others] = boxes;

  return {
    service,
    reference: orders.join(" ").slice(0, 30),
    from: {
      name: "MIZONA ECOLÓGICA",
      address: streetOf(shop),
      city: shop?.city ?? "",
      postalCode,
      phone: shop?.phone ?? "",
    },
    to: {
      name: to.name,
      address: to.street,
      city: to.city,
      postalCode: to.postal_code,
      phone: to.phone ?? "",
    },
    boxes: [first, ...others],
  };
}
