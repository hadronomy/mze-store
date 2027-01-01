import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { provinceCodeSchema, provinceOfPostalCode } from "@mze-store/territory/spain";
import { canDeliver, canSell } from "./settings";
import { readShop } from "./shop";
import { BuyerMetadataSchema } from "./tax-id";
import { readUntaxed } from "./untaxed";

interface Address {
  readonly first_name?: string | null;
  readonly last_name?: string | null;
  readonly company?: string | null;
  readonly address_1?: string | null;
  readonly city?: string | null;
  readonly postal_code?: string | null;
  readonly province?: string | null;
  readonly phone?: string | null;
}

/** The part of a Cart that decides if a Shopper can pay for it. */
interface Candidate {
  readonly email?: string | null;
  readonly shipping_address?: Address | null;
  /** Whom the Invoice names, when that is not who gets the Order. */
  readonly billing_address?: Address | null;
  readonly shipping_methods?: ReadonlyArray<unknown> | null;
  /** A carrier brings the Order. */
  readonly isDelivery: boolean;
  /** Odoo has a tax for everything in the Cart, in the Province of the address. */
  readonly isTaxed: boolean;
  readonly hasWrongTaxId: boolean;
}

const isWritten = (value: string | null | undefined) => Boolean(value?.trim());

/** What a Cart has before a Shopper pays, and how to tell. */
const NEEDS = [
  { need: "an email", isMet: ({ email }) => isWritten(email) },
  {
    need: "a first and a last name",
    isMet: ({ shipping_address: address }) =>
      isWritten(address?.first_name) && isWritten(address?.last_name),
  },
  {
    need: "a street and a city",
    isMet: ({ shipping_address: address }) =>
      isWritten(address?.address_1) && isWritten(address?.city),
  },
  {
    need: "a Province",
    isMet: ({ shipping_address: address }) =>
      provinceCodeSchema.safeParse(address?.province).success,
  },
  {
    // Odoo would refuse the Order after the payment.
    need: "a Province where the shop can sell",
    isMet: ({ isTaxed }) => isTaxed,
  },
  {
    need: "a postal code in that Province",
    isMet: ({ shipping_address: address }) =>
      // The Province decides the tax and the shipping price. The postal code is
      // where the parcel goes, so the two must agree.
      provinceOfPostalCode(address?.postal_code ?? "")?.code === address?.province,
  },
  {
    need: "a phone number for the carrier",
    isMet: ({ isDelivery, shipping_address: address }) =>
      // The carrier calls when nobody opens the door. Nine digits, or more with a prefix.
      !isDelivery || (address?.phone?.replaceAll(/\D/gu, "").length ?? 0) >= 9,
  },
  {
    need: "a name and a full address for the Invoice",
    isMet: ({ billing_address: buyer }) =>
      !buyer ||
      ((isWritten(buyer.company) || (isWritten(buyer.first_name) && isWritten(buyer.last_name))) &&
        [buyer.address_1, buyer.city, buyer.postal_code].every(isWritten)),
  },
  {
    need: "a correct tax ID, or none",
    isMet: ({ hasWrongTaxId }) => !hasWrongTaxId,
  },
  {
    need: "a way to receive the Order",
    isMet: ({ shipping_methods: methods }) => Boolean(methods?.length),
  },
] satisfies ReadonlyArray<{ need: string; isMet: (cart: Candidate) => boolean }>;

const listed = new Intl.ListFormat("en", { type: "conjunction" });

/** Refuses a Cart that could not become a correct Order. */
export async function refuseUnready(container: MedusaContainer, cartId: string): Promise<void> {
  const [{ data }, untaxed] = await Promise.all([
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "cart",
      fields: [
        "email",
        "shipping_address.*",
        "billing_address.*",
        "shipping_methods.shipping_option_id",
      ],
      filters: { id: cartId },
    }),
    readUntaxed(container),
  ]);
  const missing: Array<string> = [];
  for (const cart of data) {
    const optionId = cart.shipping_methods?.[0]?.shipping_option_id;
    const isDelivery = Boolean(optionId) && !(await readShop(container, optionId ?? ""));
    const isTaxed = (isDelivery ? canDeliver : canSell)(untaxed, cart.shipping_address?.province);
    const hasWrongTaxId = !BuyerMetadataSchema.safeParse(cart.billing_address?.metadata).success;
    missing.push(
      ...NEEDS.flatMap(({ need, isMet }) =>
        isMet({ ...cart, isDelivery, isTaxed, hasWrongTaxId }) ? [] : need,
      ),
    );
  }
  if (missing.length > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `This Cart needs ${listed.format(missing)}.`,
    );
  }
}
