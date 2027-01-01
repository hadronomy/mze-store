import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { createSoap, IN_MADRID, IN_TENERIFE, shopperOf } from "../utils/shopper";

jest.setTimeout(120 * 1000);

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let shopper: ReturnType<typeof shopperOf>;

    beforeAll(async () => {
      const seeded = await seedTerritory(getContainer(), SPAIN_DECLARATION);
      const soap = await createSoap(getContainer(), seeded);
      const { publishableKey } = await seedTerritoryProbe(getContainer(), seeded);
      shopper = shopperOf(api.defaults.baseURL, seeded, soap, publishableKey);
    });

    const namesOf = (options: ReadonlyArray<{ name: string }>) =>
      options.map(({ name }) => name).toSorted();

    describe("shipping", () => {
      it("offers delivery in every Service Zone, and pickup only in Canarias", async () => {
        const canarian = await shopper.fillCart(IN_TENERIFE);
        const peninsular = await shopper.fillCart(IN_MADRID);

        expect(namesOf(await shopper.optionsFor(canarian.id))).toEqual([
          "Envío a domicilio",
          "Recogida en la tienda",
        ]);
        expect(namesOf(await shopper.optionsFor(peninsular.id))).toEqual(["Envío a domicilio"]);
      });

      it("offers nothing in a Province where the shop does not ship", async () => {
        const { id } = await shopper.fillCart({
          ...IN_MADRID,
          postal_code: "51001",
          province: "es-ce",
        });

        expect(await shopper.optionsFor(id)).toEqual([]);
      });

      it("charges the declared price, with the tax of the Province inside", async () => {
        for (const [address, total] of [
          [IN_TENERIFE, 4.95],
          [IN_MADRID, 9.95],
        ] as const) {
          const { id } = await shopper.fillCart(address);

          expect((await shopper.choose(id, "Envío a domicilio")).shipping_total).toBeCloseTo(
            total,
            4,
          );
        }
      });

      it("is free from the declared amount, counted with tax, also when the Cart grows later", async () => {
        // Four cost 42.80 € with IGIC, and five cost 53.50 €. Without tax, five cost 50 €.
        const cart = await shopper.fillCart(IN_TENERIFE, 4);
        expect((await shopper.choose(cart.id, "Envío a domicilio")).shipping_total).toBeCloseTo(
          4.95,
          4,
        );

        const shippingFor = async (quantity: number) =>
          (await shopper.setQuantity(cart, quantity)).shipping_total;
        expect(await shippingFor(5)).toBe(0);
        expect(await shippingFor(4)).toBeCloseTo(4.95, 4);
      });
    });

    describe("before a payment", () => {
      const refused = (message: string) => ({
        status: 400,
        message: expect.stringContaining(message),
      });

      it("refuses a Cart that nobody could send", async () => {
        const { id } = await shopper.fillCart({ ...IN_TENERIFE, address_1: "", last_name: " " });

        await expect(shopper.startPayment(id)).rejects.toMatchObject(
          refused(
            "This Cart needs a first and a last name, a street and a city, and a way to receive the Order.",
          ),
        );
      });

      it("asks for a phone number only when a carrier brings the Order", async () => {
        const { id } = await shopper.fillCart({ ...IN_TENERIFE, phone: "600" });
        await shopper.choose(id, "Envío a domicilio");

        await expect(shopper.startPayment(id)).rejects.toMatchObject(
          refused("This Cart needs a phone number for the carrier."),
        );
        await shopper.choose(id, "Recogida en la tienda");
        // It passes our check, and stops at Stripe, which this suite does not start.
        await expect(shopper.startPayment(id)).rejects.not.toMatchObject(refused("phone"));
      });

      it("takes a tax ID for the Invoice, and refuses a wrong one or half an address", async () => {
        const { id } = await shopper.fillCart(IN_TENERIFE);
        await shopper.choose(id, "Envío a domicilio");

        await shopper.billTo(id, { ...IN_TENERIFE, taxId: "12345678A" });
        await expect(shopper.startPayment(id)).rejects.toMatchObject(
          refused("This Cart needs a correct tax ID, or none."),
        );
        await shopper.billTo(id, { ...IN_TENERIFE, city: "", taxId: "12345678Z" });
        await expect(shopper.startPayment(id)).rejects.toMatchObject(
          refused("This Cart needs a name and a full address for the Invoice."),
        );
        // These pass our check, and stop at Stripe, which this suite does not start.
        for (const taxId of ["12345678Z", ""]) {
          await shopper.billTo(id, { ...IN_TENERIFE, taxId });
          await expect(shopper.startPayment(id)).rejects.not.toMatchObject(refused("needs"));
        }
      });

      it("refuses a postal code in another Province", async () => {
        const { id } = await shopper.fillCart({ ...IN_TENERIFE, postal_code: "28001" });
        await shopper.choose(id, "Envío a domicilio");

        await expect(shopper.startPayment(id)).rejects.toMatchObject(
          refused("This Cart needs a postal code in that Province."),
        );
      });
    });
  },
});
