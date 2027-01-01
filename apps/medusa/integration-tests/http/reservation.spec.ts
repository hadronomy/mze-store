import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { releaseOldReservations } from "~/stock/reservation";
import { onlyCreated } from "~/territory/created";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { bringStockWorkflow } from "~/workflows/bring-stock";
import { odooItem, odooVariant, startOdoo } from "../utils/odoo";
import { signInAsOperator } from "../utils/operator";
import { startResend } from "../utils/resend";
import { createSoap, IN_TENERIFE, shopperOf } from "../utils/shopper";
import { startStripe } from "../utils/stripe";

jest.setTimeout(120 * 1000);

const SOAP = 5010;

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let shopper: ReturnType<typeof shopperOf>;
    let odoo: ReturnType<typeof startOdoo>;
    let stripe: Awaited<ReturnType<typeof startStripe>>;
    let resend: Awaited<ReturnType<typeof startResend>>;

    /** The pieces that Odoo has. One of them stays for the till. */
    const odooHas = async (pieces: number) => {
      odoo.free = { [SOAP]: `${pieces}.0000` };
      await bringStockWorkflow(getContainer()).run();
    };

    beforeEach(async () => {
      const seeded = await seedTerritory(getContainer(), SPAIN_DECLARATION);
      const soap = await createSoap(getContainer(), seeded, { isCounted: true });
      const { publishableKey } = await seedTerritoryProbe(getContainer(), seeded);
      shopper = shopperOf(api.defaults.baseURL, seeded, soap, publishableKey);
      stripe = await startStripe(api.defaults.baseURL);
      resend = await startResend();
      odoo = startOdoo();
      const variant = odooVariant(SOAP);
      odoo.items = [odooItem(501, {}, [variant])];
      await getContainer().resolve<CatalogModuleService>(CATALOG_MODULE).createCatalogMappings({
        kind: "variant",
        odoo_key: variant.integration_key,
        odoo_id: SOAP,
        medusa_id: soap.variantId,
      });
    });

    afterEach(async () => {
      odoo.stop();
      await stripe.stop();
      await resend.stop();
    });

    /** A guest with a full Cart, one step before the payment. */
    const fill = async (quantity = 1) => {
      const cart = await shopper.fillCart(IN_TENERIFE, quantity);
      await shopper.choose(cart.id, "Envío a domicilio");

      return cart;
    };
    /** One after the other, because each Cart of a guest makes the same Customer. */
    const fillMany = async (count: number) => {
      const carts = [await fill()];
      while (carts.length < count) {
        carts.push(await fill());
      }

      return carts;
    };
    const open = async (cartId: string) => String((await shopper.startPayment(cartId)).data.id);
    const buy = async (cartId: string) => {
      await stripe.pay(await open(cartId));

      return shopper.complete(cartId);
    };

    const shelf = async () => {
      const inventory = getContainer().resolve(Modules.INVENTORY);
      const level = onlyCreated(await inventory.listInventoryLevels({}), "Inventory Level");
      const reservations = await inventory.listReservationItems({});

      return {
        left: Number(level.available_quantity),
        kept: reservations.filter(({ created_by }) => created_by === "open-payment").length,
        ordered: reservations.filter(({ created_by }) => created_by !== "open-payment").length,
      };
    };
    const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60 * 1000);

    it("keeps the last piece for the Shopper who pays, and tells the next one before they pay", async () => {
      await odooHas(2);
      const [first, second] = [await fill(), await fill()];
      const intentId = await open(first.id);
      expect(await shelf()).toEqual({ left: 0, kept: 1, ordered: 0 });

      await expect(open(second.id)).rejects.toThrow("“Jabón de aloe vera” is sold out.");
      await expect(shopper.fillCart(IN_TENERIFE)).rejects.toThrow("inventory");

      // The Shopper reloads the page, which opens the payment again.
      await open(first.id);
      expect(await shelf()).toEqual({ left: 0, kept: 1, ordered: 0 });
      expect(await stripe.statusOf(intentId)).toBe("canceled");

      expect(await buy(first.id)).toMatchObject({ type: "order" });
      expect(await shelf()).toEqual({ left: 0, kept: 0, ordered: 1 });
    });

    it("gives the piece back after 15 minutes, and the payment is closed first", async () => {
      await odooHas(2);
      const [first, second] = [await fill(), await fill()];
      const intentId = await open(first.id);

      await releaseOldReservations(getContainer(), inMinutes(14));
      expect(await shelf()).toMatchObject({ left: 0, kept: 1 });

      await releaseOldReservations(getContainer(), inMinutes(16));
      expect(await shelf()).toMatchObject({ left: 1, kept: 0 });
      expect(await stripe.statusOf(intentId)).toBe("canceled");

      expect(await buy(second.id)).toMatchObject({ type: "order" });
      await expect(open(first.id)).rejects.toThrow("is sold out.");
    });

    it("keeps a piece that is paid, also when its Order is late", async () => {
      await odooHas(2);
      const { id } = await fill();
      await stripe.pay(await open(id));

      await releaseOldReservations(getContainer(), inMinutes(16));
      expect(await shelf()).toMatchObject({ left: 0, kept: 1 });
      expect(await shopper.complete(id)).toMatchObject({ type: "order" });
      expect(await shelf()).toEqual({ left: 0, kept: 0, ordered: 1 });
    });

    it("keeps the promise when the till sells the same piece, and sells it to nobody else", async () => {
      await odooHas(2);
      const [first, second, third] = [await fill(), await fill(), await fill()];
      await stripe.pay(await open(first.id));

      await odooHas(0);
      await expect(open(second.id)).rejects.toThrow("is sold out.");
      expect(await shopper.complete(first.id)).toMatchObject({ type: "order" });
      expect(await shelf()).toEqual({ left: 0, kept: 0, ordered: 1 });
      await expect(open(third.id)).rejects.toThrow("is sold out.");
    });

    it("tells an Operator at once which Order the shop cannot fill, and says it once", async () => {
      const operator = await signInAsOperator(getContainer(), api, {
        email: "marta@mze.store",
        password: "supersecret",
      });
      const shortages = async () =>
        (await api.get("/admin/odoo", operator)).data.stock.shortages.map(
          ({ title }: { title: string }) => title,
        );
      await odooHas(5);
      await buy((await fill()).id);
      const result = await buy((await fill(2)).id);
      const number = result.type === "order" ? result.order.display_id : 0;
      await open((await fill()).id);

      // The piece that stays for the till can fill an Order, and an open payment is none yet.
      await odooHas(3);
      expect(await shortages()).toEqual([]);

      await odooHas(2);
      const title = `Order ${number} needs 2 Jabón de aloe vera, and the shop has 1`;
      expect(await shortages()).toEqual([title]);
      await odooHas(1);
      const bells = await api.get("/admin/notifications?channel=feed", operator);
      expect(bells.data.notifications.map(({ data }: { data: object }) => data)).toEqual([
        expect.objectContaining({ title }),
      ]);
      expect(await resend.inboxOf("marta@mze.store")).toMatchObject([{ subject: title }]);

      await odooHas(3);
      expect(await shortages()).toEqual([]);
    });

    it("does not sell a piece that came back and that the till sold meanwhile", async () => {
      await odooHas(2);
      await open((await fill()).id);
      await odooHas(1);
      await releaseOldReservations(getContainer(), inMinutes(16));

      expect(await shelf()).toEqual({ left: 0, kept: 0, ordered: 0 });
    });

    it("lets a Shopper go back and change the Cart", async () => {
      await odooHas(3);
      const cart = await fill(2);
      const other = await fill();
      const intentId = await open(cart.id);
      await expect(open(other.id)).rejects.toThrow("is sold out.");

      const changed = await shopper.setQuantity(cart, 1);
      expect(changed.items).toMatchObject([{ quantity: 1 }]);
      expect(await stripe.statusOf(intentId)).toBe("canceled");
      expect(await shelf()).toMatchObject({ left: 2, kept: 0 });

      await open(cart.id);
      await open(other.id);
      expect(await shelf()).toMatchObject({ left: 0, kept: 2 });
      await shopper.setQuantity(cart, 1);
      await expect(shopper.setQuantity(cart, 2)).rejects.toThrow("inventory");
    });

    it("says how many are left when the Cart has more", async () => {
      await odooHas(4);
      const cart = await fill(3);
      await odooHas(3);

      await expect(open(cart.id)).rejects.toThrow("“Jabón de aloe vera”: only 2 left.");
    });

    it("keeps the piece when the Order comes too early for the payment", async () => {
      await odooHas(2);
      const [first, second] = [await fill(), await fill()];
      const intentId = await open(first.id);

      await expect(shopper.complete(first.id)).rejects.toThrow("was not authorized");
      expect(await shelf()).toEqual({ left: 0, kept: 1, ordered: 0 });
      await expect(open(second.id)).rejects.toThrow("is sold out.");

      await stripe.pay(intentId);
      expect(await shopper.complete(first.id)).toMatchObject({ type: "order" });
      expect(await shelf()).toEqual({ left: 0, kept: 0, ordered: 1 });
    });

    it("gives two pieces to exactly two of six Shoppers who pay at the same moment", async () => {
      await odooHas(3);
      const carts = await fillMany(6);
      const opened = await Promise.allSettled(carts.map(({ id }) => open(id)));

      expect(opened.filter(({ status }) => status === "fulfilled")).toHaveLength(2);
      expect(await shelf()).toEqual({ left: 0, kept: 2, ordered: 0 });
    });

    it("leaves no gap for others while a Cart becomes an Order", async () => {
      await odooHas(2);
      const [winner, others] = [await fill(), await fillMany(3)];
      await stripe.pay(await open(winner.id));

      let isOver = false;
      const hunt = async (cartId: string) => {
        const got: Array<string> = [];
        while (!isOver) {
          await open(cartId).then(
            () => got.push(cartId),
            () => null,
          );
        }

        return got;
      };
      const hunts = others.map(({ id }) => hunt(id));
      // The browser and the webhook of Stripe both want to make the Order.
      const [order] = await Promise.all([
        shopper.complete(winner.id),
        shopper.complete(winner.id),
      ]).finally(() => {
        isOver = true;
      });

      expect(order).toMatchObject({ type: "order" });
      expect((await Promise.all(hunts)).flat()).toEqual([]);
      expect(await shelf()).toEqual({ left: 0, kept: 0, ordered: 1 });
      const { data } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({ entity: "order", fields: ["id"] });
      expect(data).toHaveLength(1);
    });
  },
});
