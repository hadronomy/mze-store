import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { provinceCodeSchema, provinceOfPostalCode } from "@mze-store/territory/spain";

/** The part of a Cart that decides if a Shopper can pay for it. */
interface Candidate {
  readonly email?: string | null;
  readonly shipping_address?: {
    readonly first_name?: string | null;
    readonly last_name?: string | null;
    readonly address_1?: string | null;
    readonly city?: string | null;
    readonly postal_code?: string | null;
    readonly province?: string | null;
  } | null;
  readonly shipping_methods?: ReadonlyArray<unknown> | null;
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
    need: "a postal code in that Province",
    isMet: ({ shipping_address: address }) =>
      // The Province decides the tax and the shipping price. The postal code is
      // where the parcel goes, so the two must agree.
      provinceOfPostalCode(address?.postal_code ?? "")?.code === address?.province,
  },
  {
    need: "a way to receive the Order",
    isMet: ({ shipping_methods: methods }) => Boolean(methods?.length),
  },
] satisfies ReadonlyArray<{ need: string; isMet: (cart: Candidate) => boolean }>;

const listed = new Intl.ListFormat("en", { type: "conjunction" });

/** Refuses a Cart that could not become a correct Order. */
export async function refuseUnready(container: MedusaContainer, cartId: string): Promise<void> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    fields: ["email", "shipping_address.*", "shipping_methods.id"],
    filters: { id: cartId },
  });
  const missing = data.flatMap((cart) =>
    NEEDS.flatMap(({ need, isMet }) => (isMet(cart) ? [] : need)),
  );
  if (missing.length > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `This Cart needs ${listed.format(missing)}.`,
    );
  }
}
