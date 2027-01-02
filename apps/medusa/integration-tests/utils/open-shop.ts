import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import drawOrderNumbers from "~/migration-scripts/004-order-numbers";
import { onlyCreated } from "~/territory/created";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { startResend } from "./resend";
import { createSoap, shopperOf } from "./shopper";
import type { Address } from "./shopper";
import { startStripe } from "./stripe";
import { until } from "./until";

/** Intl puts a hard space before the €, and a headline has one to stay in one piece. */
const readable = (text: string) => text.replaceAll("\u00a0", " ");

/** A shop with one Product, where a guest can buy and read their emails. */
export async function openShop(container: MedusaContainer, baseUrl: string) {
  // The test runner applies the migrations of Medusa, and not our scripts.
  await drawOrderNumbers({ container });
  const seeded = await seedTerritory(container, SPAIN_DECLARATION);
  const locations = container.resolve(Modules.STOCK_LOCATION);
  await locations.updateStockLocations(
    onlyCreated(await locations.listStockLocations({}), "stock location").id,
    {
      address: {
        address_1: "Calle de la Tienda 3",
        city: "La Laguna",
        postal_code: "38201",
        country_code: "es",
        phone: "922 00 00 00",
      },
    },
  );
  const soap = await createSoap(container, seeded);
  const { publishableKey } = await seedTerritoryProbe(container, seeded);
  const shopper = shopperOf(baseUrl, seeded, soap, publishableKey);
  const stripe = await startStripe(baseUrl);
  const resend = await startResend();

  const inboxOf = async (address: string) =>
    (await resend.inboxOf(address)).map((email) => ({
      ...email,
      text: readable(email.text),
      html: readable(email.html),
    }));

  /** Stops where the Shopper sees the form of Stripe. */
  const startBuying = async (
    email: string,
    address: Address,
    option: string,
    quantity = 1,
    buyer?: Parameters<typeof shopper.billTo>[1],
  ) => {
    const { id } = await shopper.fillCart(address, quantity, email);
    if (buyer) {
      await shopper.billTo(id, buyer);
    }
    await shopper.choose(id, option);
    const session = await shopper.startPayment(id);

    return {
      pay: async () => {
        await stripe.pay(String(session.data["id"]));
        const bought = await shopper.complete(id);
        if (bought.type !== "order") {
          throw new Error("The Cart did not become an Order.");
        }

        return bought.order;
      },
    };
  };

  return {
    resend,
    inboxOf,
    publishableKey,

    /** What the checkout offers, by name. The price has the tax inside, as in the total of the Cart. */
    offers: async (address: Address, quantity: number) => {
      const { id } = await shopper.fillCart(address, quantity);
      const names = (await shopper.optionsFor(id)).map(({ name }) => name).toSorted();
      const offers: Array<{ readonly name: string; readonly price: number }> = [];
      for (const name of names) {
        const { shipping_total: total } = await shopper.choose(id, name);
        offers.push({ name, price: Number(total.toFixed(2)) });
      }

      return offers;
    },

    /** Each Shopper has an address of their own, so each inbox holds one Order. */
    buy: async (...cart: Parameters<typeof startBuying>) => (await startBuying(...cart)).pay(),
    startBuying,
    checkout: shopper.checkout,

    /** Waits for an email with these words in its subject. */
    emailAbout: async (address: string, words: string) => {
      const matching = async () =>
        (await inboxOf(address)).filter(({ subject }) => subject.includes(words));
      await until(async () => (await matching()).length > 0);

      return onlyCreated(await matching(), "email");
    },

    close: async () => {
      await stripe.stop();
      await resend.stop();
    },
  };
}
