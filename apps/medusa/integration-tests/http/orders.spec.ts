import type { HttpTypes } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import { followOrders } from "~/orders/follow";
import { onlyCreated } from "~/territory/created";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { bringStockWorkflow } from "~/workflows/bring-stock";
import { followOrdersWorkflow } from "~/workflows/follow-orders";
import { odooItem, odooVariant, startOdoo } from "../utils/odoo";
import { signInAsOperator } from "../utils/operator";
import { startResend } from "../utils/resend";
import { createSoap, IN_MADRID, IN_TENERIFE, shopperOf } from "../utils/shopper";
import type { Address } from "../utils/shopper";
import { startStripe } from "../utils/stripe";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

const SOAP = 5010;

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let shopper: ReturnType<typeof shopperOf>;
    let odoo: ReturnType<typeof startOdoo>;
    let stripe: Awaited<ReturnType<typeof startStripe>>;
    let resend: Awaited<ReturnType<typeof startResend>>;
    let operator: Awaited<ReturnType<typeof signInAsOperator>>;
    let soap: { readonly variantId: string };
    const variant = odooVariant(SOAP);

    const records = () => getContainer().resolve<OdooModuleService>(ODOO_MODULE);
    const follow = () => followOrders(getContainer());
    /** An Operator does not want to wait for the next try. */
    const again = (recordId: string) =>
      followOrdersWorkflow(getContainer()).run({ input: { again: recordId } });
    const map = () =>
      getContainer().resolve<CatalogModuleService>(CATALOG_MODULE).createCatalogMappings({
        kind: "variant",
        odoo_key: variant.integration_key,
        odoo_id: SOAP,
        medusa_id: soap.variantId,
      });

    beforeEach(async () => {
      const seeded = await seedTerritory(getContainer(), SPAIN_DECLARATION);
      soap = await createSoap(getContainer(), seeded, { isCounted: true });
      const { publishableKey } = await seedTerritoryProbe(getContainer(), seeded);
      shopper = shopperOf(api.defaults.baseURL, seeded, soap, publishableKey);
      stripe = await startStripe(api.defaults.baseURL);
      resend = await startResend();
      operator = await signInAsOperator(getContainer(), api, {
        email: "marta@mze.store",
        password: "supersecret",
      });
      odoo = startOdoo();
      odoo.items = [odooItem(501, {}, [variant])];
      odoo.free = { [SOAP]: "10.0000" };
      await map();
      await bringStock();
    });

    afterEach(async () => {
      odoo.stop();
      await stripe.stop();
      await resend.stop();
    });

    const bringStock = () => bringStockWorkflow(getContainer()).run();

    const buy = async (
      quantity = 1,
      address: Address = IN_TENERIFE,
      option = "Envío a domicilio",
      buyer?: Parameters<typeof shopper.billTo>[1],
    ) => {
      const { id } = await shopper.fillCart(address, quantity);
      if (buyer) {
        await shopper.billTo(id, buyer);
      }
      await shopper.choose(id, option);
      await stripe.pay(String((await shopper.startPayment(id)).data.id));
      const bought = await shopper.complete(id);
      if (bought.type !== "order") {
        throw new Error("The Cart did not become an Order.");
      }

      return bought.order;
    };

    /** The events run on their own, so each look waits for them. */
    const recordOf = async (orderId: string, kind: string, state: string) => {
      const find = async () =>
        (await records().listSyncRecords({ order_id: orderId })).find(
          (record) => record.kind === kind && record.state === state,
        );
      await until(async () => (await find()) !== undefined);

      return onlyCreated(
        [await find()].flatMap((record) => record ?? []),
        "Sync Record",
      );
    };

    const ship = async ({ id, items }: HttpTypes.StoreOrder, quantity: number) => {
      const lines = [{ id: onlyCreated(items ?? [], "line item").id, quantity }];
      const { data } = await api.post(
        `/admin/orders/${id}/fulfillments?fields=+fulfillments.*`,
        { items: lines },
        operator,
      );
      const parcel = data.order.fulfillments.at(-1);
      await api.post(
        `/admin/orders/${id}/fulfillments/${parcel.id}/shipments`,
        { items: lines, labels: [] },
        operator,
      );
    };

    const refund = async (orderId: string, amount: number) => {
      const { data } = await api.get(
        `/admin/orders/${orderId}?fields=payment_collections.payments.id`,
        operator,
      );
      const [{ payments }] = data.order.payment_collections;
      await api.post(`/admin/payments/${payments[0].id}/refund`, { amount }, operator);
    };

    const forSale = async () => {
      const inventory = getContainer().resolve(Modules.INVENTORY);

      return Number(
        onlyCreated(await inventory.listInventoryLevels({}), "Inventory Level").available_quantity,
      );
    };

    it("tells Odoo about a paid Order, to the cent, and keeps the Invoice number", async () => {
      const order = await buy(3);
      const record = await recordOf(order.id, "order", "accepted");

      expect(record).toMatchObject({
        sale_name: "S00001",
        invoice_number: "WEB/2027/00001",
        reason: null,
        // It names the Shopper, and nobody needs it any more.
        request: null,
      });
      expect(odoo.sales.operations).toEqual([
        {
          kind: "order",
          request: {
            id: order.id,
            number: String(order.display_id),
            currency: "EUR",
            customer: {
              name: "Carmen Pérez",
              street: "Calle Ejemplo 12",
              street2: null,
              zip: "38001",
              city: "Santa Cruz de Tenerife",
              province: "TF",
              country: "ES",
              phone: "+34 600 00 00 00",
              email: "carmen@example.com",
              tax_id: null,
            },
            deliver_to: expect.objectContaining({ name: "Carmen Pérez" }),
            lines: [
              {
                integration_key: variant.integration_key,
                name: "Jabón de aloe vera · 100 g",
                quantity: 3,
                tax_rate: "7",
                total: "32.10",
              },
              {
                integration_key: null,
                name: "Envío a domicilio",
                quantity: 1,
                tax_rate: "7",
                total: "4.95",
              },
            ],
            total: "37.05",
            payment: {
              on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
              label: expect.any(String),
              reference: expect.stringMatching(/^pi_/),
            },
          },
        },
      ]);
    });

    it("says that nobody sends an Order that waits in the shop, and uses the tax of the Province", async () => {
      const pickup = await buy(1, IN_TENERIFE, "Recogida en la tienda");
      await recordOf(pickup.id, "order", "accepted");
      const far = await buy(1, IN_MADRID);
      await recordOf(far.id, "order", "accepted");

      expect(odoo.sales.operations).toMatchObject([
        { request: { deliver_to: null, lines: [{ total: "10.70" }, { total: "0.00" }] } },
        { request: { lines: [{ tax_rate: "21", total: "12.10" }, { tax_rate: "21" }] } },
      ]);
    });

    it("names a company and its tax ID on the Invoice, and sends the Parcel to the Shopper", async () => {
      const company = { company: "Herbolario Teide S.L.", address_1: "Calle Mayor 1" };
      const both = { ...IN_TENERIFE, taxId: "12345678-z" };
      const office = { ...IN_TENERIFE, ...company, taxId: " b58378431 " };
      for (const buyer of [office, both]) {
        const { id } = await buy(1, IN_TENERIFE, "Envío a domicilio", buyer);
        await recordOf(id, "order", "accepted");
      }

      const shopperHome = { name: "Carmen Pérez", street: "Calle Ejemplo 12" };
      expect(odoo.sales.operations).toMatchObject([
        {
          request: {
            customer: { name: company.company, street: "Calle Mayor 1", tax_id: "B58378431" },
            deliver_to: { ...shopperHome, tax_id: null },
          },
        },
        {
          // One person, so Odoo keeps one contact.
          request: {
            customer: { ...shopperHome, tax_id: "12345678Z" },
            deliver_to: { ...shopperHome, tax_id: "12345678Z" },
          },
        },
      ]);
    });

    it("makes one sale when the answer of Odoo gets lost, and says the same each time", async () => {
      odoo.sales.losesAnswers = true;
      const order = await buy();
      await until(async () => odoo.sales.calls > 0);
      const waiting = await recordOf(order.id, "order", "waiting");
      await until(async () => (await records().retrieveSyncRecord(waiting.id)).tries > 0);

      odoo.sales.losesAnswers = false;
      const callsBefore = odoo.sales.calls;
      await follow();
      // It is not time yet.
      expect(odoo.sales.calls).toBe(callsBefore);
      await again(waiting.id);

      expect(await records().retrieveSyncRecord(waiting.id)).toMatchObject({
        state: "accepted",
        invoice_number: "WEB/2027/00001",
      });
      expect(odoo.sales.operations).toHaveLength(1);
    });

    it("finds an Order whose event got lost, and writes the same request", async () => {
      const order = await buy(2);
      const { id } = await recordOf(order.id, "order", "accepted");
      await records().deleteSyncRecords(id);

      await Promise.all([follow(), follow()]);
      // Odoo refuses the same Order with other data, so this one is the same.
      expect(await recordOf(order.id, "order", "accepted")).toMatchObject({
        invoice_number: "WEB/2027/00001",
      });
      expect(odoo.sales.operations).toHaveLength(1);
    });

    it("waits for a person when a Variant did not come from Odoo", async () => {
      const catalog = getContainer().resolve<CatalogModuleService>(CATALOG_MODULE);
      const [mapping] = await catalog.listCatalogMappings({});
      await catalog.deleteCatalogMappings(String(mapping?.id));
      const order = await buy();
      const refused = await recordOf(order.id, "order", "refused");
      expect(refused.reason).toContain("“Jabón de aloe vera” did not come from Odoo");
      await follow();
      expect(odoo.sales.calls).toBe(0);

      await map();
      await again(refused.id);
      await recordOf(order.id, "order", "accepted");
    });

    it("drops an Order that Odoo refused and that an Operator cancels", async () => {
      odoo.sales.refusal = { code: "tax_differs", message: "Odoo has 0 % here." };
      const order = await buy();
      expect(await recordOf(order.id, "order", "refused")).toMatchObject({
        reason: "Odoo has 0 % here.",
      });
      await bringStock();
      expect(await forSale()).toBe(8);

      await api.post(`/admin/orders/${order.id}/cancel`, {}, operator);
      await recordOf(order.id, "cancellation", "dropped");
      await follow();
      const all = await records().listSyncRecords({ order_id: order.id });
      expect(all.map(({ kind, state }) => `${kind} ${state}`).toSorted()).toEqual([
        "cancellation dropped",
        "order dropped",
        "refund dropped",
      ]);
      expect(odoo.sales.operations).toEqual([]);
      await bringStock();
      expect(await forSale()).toBe(9);
    });

    it("tells Odoo about each Parcel and refund, and never before the Order", async () => {
      odoo.sales.isDown = true;
      const order = await buy(2);
      await ship(order, 1);
      await refund(order.id, 5);
      const sale = await recordOf(order.id, "order", "waiting");
      await recordOf(order.id, "parcel", "waiting");
      await recordOf(order.id, "refund", "waiting");

      odoo.sales.isDown = false;
      await again(sale.id);
      expect(odoo.sales.operations).toMatchObject([
        { kind: "order" },
        {
          kind: "parcel",
          request: {
            order_id: order.id,
            lines: [{ integration_key: variant.integration_key, quantity: 1 }],
          },
        },
        { kind: "refund", request: { order_id: order.id, total: "5.00" } },
      ]);
      expect(await recordOf(order.id, "refund", "accepted")).toMatchObject({
        invoice_number: "RWEB/2027/00003",
      });
    });

    it("cancels the sale, and gives all the money back in Odoo too", async () => {
      const order = await buy();
      await recordOf(order.id, "order", "accepted");
      await api.post(`/admin/orders/${order.id}/cancel`, {}, operator);
      await recordOf(order.id, "cancellation", "accepted");
      await recordOf(order.id, "refund", "accepted");

      expect(odoo.sales.operations.map(({ kind }) => kind).toSorted()).toEqual([
        "cancellation",
        "order",
        "refund",
      ]);
      expect(odoo.sales.operations).toContainEqual(
        expect.objectContaining({ request: expect.objectContaining({ total: "15.65" }) }),
      );
      await bringStock();
      expect(await forSale()).toBe(9);
    });

    const delivered = async (recordId: string) => {
      await until(async () => (await records().retrieveSyncRecord(recordId)).delivered_at !== null);
    };
    const invoicesIn = async (address: string) =>
      (await resend.inboxOf(address))
        .map(({ subject }) => subject)
        .filter((subject) => /^(Factura|Reembolso)/.test(subject));

    it("sends the Shopper the Invoice and each credit note, with the document inside", async () => {
      const order = await buy(2);
      const sale = await recordOf(order.id, "order", "accepted");
      await delivered(sale.id);
      await refund(order.id, 5);
      await delivered((await recordOf(order.id, "refund", "accepted")).id);

      expect((await invoicesIn("carmen@example.com")).toSorted()).toEqual([
        `Factura de tu pedido ${order.display_id}`,
        `Reembolso de 5,00\u00a0€ de tu pedido ${order.display_id}`,
      ]);
      expect(resend.filesFor("carmen@example.com")).toEqual(
        expect.arrayContaining([
          "Factura simplificada WEB-2027-00001.pdf",
          "Factura rectificativa RWEB-2027-00002.pdf",
        ]),
      );

      const { headers, data } = await api.get(`/admin/orders/${order.id}/invoices/${sale.id}`, {
        ...operator,
        responseType: "arraybuffer",
      });
      expect(headers["content-type"]).toBe("application/pdf");
      expect(Buffer.from(data).subarray(0, 5).toString()).toBe("%PDF-");
      await expect(
        api.get(`/admin/orders/order_other/invoices/${sale.id}`, operator),
      ).rejects.toMatchObject({ response: { status: 404 } });
    });

    it("keeps an Invoice until it leaves, and sends it to the address of that moment", async () => {
      odoo.sales.isDown = true;
      const order = await buy();
      const { id } = await recordOf(order.id, "order", "waiting");
      await until(async () => (await records().retrieveSyncRecord(id)).tries > 0);
      await until(async () => (await resend.inboxOf("carmen@example.com")).length === 1);
      odoo.sales.isDown = false;
      resend.failNextTo("carmen@example.com");
      await again(id);
      expect(await records().retrieveSyncRecord(id)).toMatchObject({
        state: "accepted",
        delivered_at: null,
        tries: 1,
        reason: expect.stringContaining("Resend is down."),
      });

      await api.post(`/admin/orders/${order.id}`, { email: "right@example.com" }, operator);
      const path = `/admin/orders/${order.id}/emails`;
      const send = () => api.post(path, { about: id }, operator);
      expect((await send()).data.emails).toMatchObject([
        { kind: "order-confirmation" },
        { kind: "invoice", about: id, state: "sent", to: "right@example.com" },
      ]);
      expect(await invoicesIn("right@example.com")).toHaveLength(1);
      // Nobody asked, so nobody gets a second one.
      await followOrdersWorkflow(getContainer()).run({ input: {} });
      expect(await invoicesIn("right@example.com")).toHaveLength(1);
      await send();
      expect(await invoicesIn("right@example.com")).toHaveLength(2);
      expect(await invoicesIn("carmen@example.com")).toHaveLength(0);
    });

    const problems = async () => (await api.get("/admin/odoo", operator)).data.orders.problems;

    it("tells an Operator at once what Odoo refused, and tries it again from the Order", async () => {
      odoo.sales.refusal = { code: "tax_differs", message: "Odoo has 0 % here." };
      const order = await buy();
      const refused = await recordOf(order.id, "order", "refused");
      const title = `Odoo rechazó el pedido ${order.display_id}`;
      await until(async () => (await resend.inboxOf("marta@mze.store")).length > 0);
      await followOrdersWorkflow(getContainer()).run({ input: {} });

      expect(await resend.inboxOf("marta@mze.store")).toMatchObject([{ subject: title }]);
      expect(await problems()).toEqual([
        {
          order_id: order.id,
          order_number: order.display_id,
          what: "refused",
          kind: "order",
          count: 1,
          reason: "Odoo has 0 % here.",
        },
      ]);

      const path = `/admin/orders/${order.id}/odoo`;
      const tryAgain = () => api.post(path, { record_id: refused.id }, operator);
      expect((await tryAgain()).data.records).toMatchObject([
        { kind: "order", state: "refused", reason: "Odoo has 0 % here." },
      ]);
      odoo.sales.refusal = null;
      expect((await tryAgain()).data.records).toMatchObject([
        { kind: "order", state: "accepted", reason: null, invoice_number: "WEB/2027/00001" },
      ]);
      expect(await problems()).toEqual([]);
    });

    it("says it once when Orders wait for too long, and when an Invoice does", async () => {
      const anHourAgo = new Date(Date.now() - 61 * 60 * 1000);
      odoo.sales.isDown = true;
      const order = await buy();
      const { id } = await recordOf(order.id, "order", "waiting");
      await until(async () => (await records().retrieveSyncRecord(id)).tries > 0);
      await refund(order.id, 5);
      await recordOf(order.id, "refund", "waiting");
      expect(await problems()).toEqual([]);
      const { data } = await api.get(`/admin/orders/${order.id}/odoo`, operator);
      expect(data.records).toMatchObject([{ state: "waiting" }, { state: "blocked" }]);

      await records().updateSyncRecords({ id, happened_at: anHourAgo });
      expect(await problems()).toMatchObject([
        { what: "late", count: 1, order_number: order.display_id },
      ]);

      odoo.sales.isDown = false;
      resend.failNextTo("carmen@example.com");
      await again(id);
      expect(await problems()).toEqual([]);
      await records().updateSyncRecords({ id, accepted_at: anHourAgo });
      expect(await problems()).toMatchObject([
        { what: "undelivered", count: 1, order_number: order.display_id },
      ]);
      await again(id);
      expect(await problems()).toEqual([]);
    });

    it("counts a sold piece once, whoever knows of it", async () => {
      expect(await forSale()).toBe(9);
      odoo.sales.isDown = true;
      const order = await buy(2);
      const sale = await recordOf(order.id, "order", "waiting");
      expect(await forSale()).toBe(7);
      await bringStock();
      expect(await forSale()).toBe(7);

      // The Parcel leaves before Odoo hears of the Order, and ends the Reservation.
      await ship(order, 1);
      await bringStock();
      expect(await forSale()).toBe(7);

      odoo.sales.isDown = false;
      await again(sale.id);
      expect(await forSale()).toBe(7);
      await bringStock();
      expect(await forSale()).toBe(7);
      expect(await records().retrieveSyncRecord(sale.id)).toMatchObject({
        counted_at: expect.any(Date),
      });

      await ship(order, 1);
      await bringStock();
      expect(await forSale()).toBe(7);

      // The next Shopper opens a payment, which writes the stock too.
      const { id } = await shopper.fillCart(IN_TENERIFE, 3);
      await shopper.choose(id, "Envío a domicilio");
      await shopper.startPayment(id);
      expect(await forSale()).toBe(4);
      await bringStock();
      expect(await forSale()).toBe(4);
    });
  },
});
