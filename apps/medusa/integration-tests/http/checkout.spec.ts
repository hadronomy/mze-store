import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import type { SeededTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { createSoap, IN_MADRID, IN_TENERIFE } from "../utils/shopper";

jest.setTimeout(120 * 1000);

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let seeded: SeededTerritory;
    let soap: { readonly variantId: string };
    let publishableKey: string;

    beforeAll(async () => {
      seeded = await seedTerritory(getContainer(), SPAIN_DECLARATION);
      soap = await createSoap(getContainer(), seeded);
      ({ publishableKey } = await seedTerritoryProbe(getContainer(), seeded));
    });

    const asShopper = () => ({ headers: { "x-publishable-api-key": publishableKey } });

    const cartWith = async (address: typeof IN_TENERIFE, quantity = 1) => {
      const { data } = await api.post(
        "/store/carts",
        {
          region_id: seeded.regionId,
          email: "carmen@example.com",
          shipping_address: address,
          items: [{ variant_id: soap.variantId, quantity }],
        },
        asShopper(),
      );

      return data.cart;
    };

    const optionsFor = async (cartId: string) => {
      const { data } = await api.get(`/store/shipping-options?cart_id=${cartId}`, asShopper());

      return data.shipping_options as Array<{ id: string; name: string; amount: number }>;
    };

    const choose = async (cartId: string, name: string) => {
      const option = (await optionsFor(cartId)).find((candidate) => candidate.name === name);
      const { data } = await api.post(
        `/store/carts/${cartId}/shipping-methods`,
        { option_id: option?.id },
        asShopper(),
      );

      return data.cart;
    };

    const startPayment = async (cartId: string) => {
      const { data } = await api.post(
        "/store/payment-collections",
        { cart_id: cartId },
        asShopper(),
      );

      return api.post(
        `/store/payment-collections/${data.payment_collection.id}/payment-sessions`,
        { provider_id: "pp_stripe_stripe" },
        asShopper(),
      );
    };

    const namesOf = (options: ReadonlyArray<{ name: string }>) =>
      options.map(({ name }) => name).toSorted();

    describe("shipping", () => {
      it("offers delivery in every Service Zone, and pickup only in Canarias", async () => {
        const canarian = await cartWith(IN_TENERIFE);
        const peninsular = await cartWith(IN_MADRID);

        expect(namesOf(await optionsFor(canarian.id))).toEqual([
          "Envío a domicilio",
          "Recogida en la tienda",
        ]);
        expect(namesOf(await optionsFor(peninsular.id))).toEqual(["Envío a domicilio"]);
      });

      it("offers nothing in a Province where the shop does not ship", async () => {
        const { id } = await cartWith({ ...IN_MADRID, postal_code: "51001", province: "es-ce" });

        expect(await optionsFor(id)).toEqual([]);
      });

      it("charges the declared price, with the tax of the Province inside", async () => {
        for (const [address, total] of [
          [IN_TENERIFE, 4.95],
          [IN_MADRID, 9.95],
        ] as const) {
          const { id } = await cartWith(address);

          expect((await choose(id, "Envío a domicilio")).shipping_total).toBeCloseTo(total, 4);
        }
      });

      it("is free from the declared amount, counted with tax, also when the Cart grows later", async () => {
        // Four cost 42.80 € with IGIC, and five cost 53.50 €. Without tax, five cost 50 €.
        const { id, items } = await cartWith(IN_TENERIFE, 4);
        expect((await choose(id, "Envío a domicilio")).shipping_total).toBeCloseTo(4.95, 4);

        const setQuantity = async (quantity: number) =>
          (
            await api.post(
              `/store/carts/${id}/line-items/${items[0].id}`,
              { quantity },
              asShopper(),
            )
          ).data.cart.shipping_total;
        expect(await setQuantity(5)).toBe(0);
        expect(await setQuantity(4)).toBeCloseTo(4.95, 4);
      });
    });

    describe("before a payment", () => {
      const refused = (message: string) => ({
        response: { status: 400, data: { message: expect.stringContaining(message) } },
      });

      it("refuses a Cart that nobody could send", async () => {
        const { id } = await cartWith({ ...IN_TENERIFE, address_1: "", last_name: " " });

        await expect(startPayment(id)).rejects.toMatchObject(
          refused(
            "This Cart needs a first and a last name, a street and a city, and a way to receive the Order.",
          ),
        );
      });

      it("refuses a postal code in another Province", async () => {
        const { id } = await cartWith({ ...IN_TENERIFE, postal_code: "28001" });
        await choose(id, "Envío a domicilio");

        await expect(startPayment(id)).rejects.toMatchObject(
          refused("This Cart needs a postal code in that Province."),
        );
      });
    });
  },
});
