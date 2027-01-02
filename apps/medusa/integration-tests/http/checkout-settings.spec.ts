import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { offersFor, problemsOf } from "~/checkout/settings";
import type { CheckoutSettings, CheckoutSettingsResponse, Zone } from "~/checkout/settings";
import { onlyCreated } from "~/territory/created";
import { openShop } from "../utils/open-shop";
import { signInAsOperator } from "../utils/operator";
import { IN_MADRID, IN_TENERIFE } from "../utils/shopper";
import type { Address } from "../utils/shopper";

jest.setTimeout(120 * 1000);

const PATH = "/admin/checkout";
const IN_CEUTA: Address = { ...IN_MADRID, city: "Ceuta", postal_code: "51001", province: "es-ce" };

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let shop: Awaited<ReturnType<typeof openShop>>;
    let operator: Awaited<ReturnType<typeof signInAsOperator>>;

    beforeAll(async () => {
      shop = await openShop(getContainer(), api.defaults.baseURL);
    });

    beforeEach(async () => {
      operator = await signInAsOperator(getContainer(), api, {
        email: "operator@mze.store",
        password: "supersecret",
      });
    });

    afterAll(() => shop?.close());

    const read = async (): Promise<CheckoutSettingsResponse> =>
      (await api.get(PATH, operator)).data;

    const save = async (
      change: (settings: CheckoutSettings) => CheckoutSettings,
      revision?: string,
    ): Promise<CheckoutSettingsResponse> => {
      const now = await read();
      const body = { revision: revision ?? now.revision, settings: change(now.settings) };

      return (await api.post(PATH, body, operator)).data;
    };

    const zoneNamed = ({ zones }: CheckoutSettings, name: string) =>
      onlyCreated(
        zones.filter((zone) => zone.name === name),
        `zone ${name}`,
      );

    const changeZone =
      (name: string, change: (zone: Zone) => Partial<Zone>) =>
      (settings: CheckoutSettings): CheckoutSettings => ({
        ...settings,
        zones: settings.zones.map((zone) =>
          zone.name === name ? { ...zone, ...change(zone) } : zone,
        ),
      });

    const refused = (status: number, words: string) => ({
      response: { status, data: { message: expect.stringContaining(words) } },
    });

    it("shows what a Shopper pays, with the tax inside", async () => {
      const { settings, taxes, other_options } = await read();

      expect(settings.zones).toMatchObject([
        {
          name: "Canarias",
          provinces: ["es-gc", "es-tf"],
          rates: [{ name: "Envío a domicilio", price: 4.95, free_from: 50, is_example: true }],
        },
        {
          name: "Peninsula and Baleares",
          rates: [{ price: 9.95, free_from: 100, is_example: true }],
        },
      ]);
      expect(zoneNamed(settings, "Peninsula and Baleares").provinces).toHaveLength(48);
      expect(taxes).toHaveLength(52);
      expect(taxes).toContainEqual({ province: "es-tf", name: "IGIC tipo general", percent: 7 });
      expect(other_options).toEqual([]);
    });

    it("needs an Operator", async () => {
      await expect(api.get(PATH)).rejects.toMatchObject({ response: { status: 401 } });
    });

    it("charges the saved price to the cent, and predicts what the checkout offers", async () => {
      const { settings, ...rules } = await save(
        changeZone("Canarias", ({ rates }) => ({
          rates: rates.map((rate) => ({ ...rate, price: 5.5, free_from: 42.8, is_example: false })),
        })),
      );
      expect(zoneNamed(settings, "Canarias").rates).toMatchObject([
        { price: 5.5, free_from: 42.8, is_example: false },
      ]);

      // A soap costs 10.70 € in Canarias and 12.10 € on the peninsula. Four of them reach 42.80 €.
      for (const [address, soap] of [
        [IN_TENERIFE, 10.7],
        [IN_MADRID, 12.1],
        [IN_CEUTA, 12.1],
      ] as const) {
        for (const quantity of [1, 4, 9]) {
          const charged = await shop.offers(address, quantity);
          const predicted = offersFor(
            settings,
            address.province,
            Number((soap * quantity).toFixed(2)),
            rules,
          );

          expect(charged).toEqual(
            predicted
              .map(({ name, price }) => ({ name, price }))
              .toSorted((one, other) => one.name.localeCompare(other.name)),
          );
        }
      }
    });

    it("saves the prices of several zones at once, each in its own zone", async () => {
      const { settings } = await save(({ zones, ...rest }) => ({
        ...rest,
        zones: zones.map((zone) => ({
          ...zone,
          rates: zone.rates.map((rate) => ({
            ...rate,
            price: zone.name === "Canarias" ? 3.5 : 12.25,
          })),
        })),
      }));

      expect(
        Object.fromEntries(settings.zones.map(({ name, rates }) => [name, rates[0]?.price])),
      ).toEqual({ Canarias: 3.5, "Peninsula and Baleares": 12.25 });
    });

    it("moves a Province to a new zone, and back when the zone goes", async () => {
      const split = await save((settings) => ({
        ...changeZone("Canarias", ({ rates }) => ({ provinces: ["es-tf"], rates }))(settings),
        zones: [
          ...changeZone("Canarias", () => ({ provinces: ["es-tf"] }))(settings).zones,
          {
            name: "Las Palmas",
            provinces: ["es-gc"],
            rates: [{ name: "Envío a domicilio", price: 6, free_from: null, is_example: false }],
          },
        ],
      }));
      const inLasPalmas = { ...IN_TENERIFE, postal_code: "35001", province: "es-gc" as const };
      expect(zoneNamed(split.settings, "Las Palmas").provinces).toEqual(["es-gc"]);
      expect(await shop.offers(inLasPalmas, 1)).toContainEqual({
        name: "Envío a domicilio",
        price: 6,
      });

      const joined = await save((settings) => ({
        ...settings,
        zones: changeZone("Canarias", () => ({ provinces: ["es-gc", "es-tf"] }))(
          settings,
        ).zones.filter(({ name }) => name !== "Las Palmas"),
      }));
      expect(joined.settings.zones.map(({ name }) => name)).toEqual([
        "Canarias",
        "Peninsula and Baleares",
      ]);
    });

    it("still writes the emails of an Order whose zone is gone", async () => {
      await save((settings) => ({
        ...settings,
        zones: [
          ...settings.zones,
          {
            name: "Ceuta",
            provinces: ["es-ce"],
            rates: [{ name: "Envío a Ceuta", price: 15, free_from: null, is_example: false }],
          },
        ],
      }));
      const order = await shop.buy("ceuta@example.com", IN_CEUTA, "Envío a Ceuta");
      const line = onlyCreated(order.items ?? [], "line item");
      const { data: prepared } = await api.post(
        `/admin/orders/${order.id}/fulfillments?fields=+fulfillments.*`,
        { items: [{ id: line.id, quantity: 1 }] },
        operator,
      );
      await save((settings) => ({
        ...settings,
        zones: settings.zones.filter(({ name }) => name !== "Ceuta"),
      }));

      await api.post(
        `/admin/orders/${order.id}/fulfillments/${prepared.order.fulfillments[0].id}/shipments`,
        { items: [{ id: line.id, quantity: 1 }], labels: [] },
        operator,
      );
      await shop.emailAbout("ceuta@example.com", "va de camino");
      const { data } = await api.get(`/admin/orders/${order.id}/emails`, operator);
      expect(data.emails).toMatchObject([{ kind: "order-confirmation" }, { kind: "on-its-way" }]);
    });

    it("refuses what no Shopper could use, and changes nothing", async () => {
      const before = await read();

      await expect(
        save(changeZone("Canarias", ({ provinces }) => ({ provinces: [...provinces, "es-ce"] }))),
      ).rejects.toMatchObject(refused(400, "Canarias has Provinces with different taxes."));
      await expect(
        save((settings) => ({
          ...settings,
          zones: [
            ...settings.zones,
            { ...zoneNamed(settings, "Canarias"), id: undefined, name: "Copy", rates: [] },
          ],
        })),
      ).rejects.toMatchObject(refused(400, "Las Palmas is in Canarias and Copy."));
      await expect(
        save(({ pickup, ...others }) => ({
          ...others,
          pickup: pickup && {
            ...pickup,
            address: { street: "Calle Mayor 1", postal_code: "99001", city: "La Laguna" },
          },
        })),
      ).rejects.toMatchObject(refused(400, "needs a postal code"));

      expect(await read()).toEqual(before);
    });

    it("says what is missing while an Operator still writes", async () => {
      const { settings, taxes } = await read();
      const { zones, pickup } = settings;

      expect(problemsOf(settings, taxes)).toEqual([]);
      expect(
        problemsOf(
          {
            ...settings,
            zones: [...zones, { name: " ", provinces: [], rates: [] }],
            pickup: pickup && {
              ...pickup,
              address: { street: "Calle Mayor 1", postal_code: "", city: "" },
            },
          },
          taxes,
        ),
      ).toEqual([
        "A zone needs a name.",
        "The new zone has no Province.",
        "The new zone has no delivery price.",
        "The address of the shop needs a street and a city.",
        "The address of the shop needs a postal code with five digits.",
      ]);
    });

    it("takes a deleted zone back when a later part of the save fails", async () => {
      const before = await read();

      // The zone of the pickup has the name Shop, and Medusa takes a name only once.
      await expect(
        save(({ zones, ...others }) => ({
          ...others,
          zones: zones
            .map((zone) =>
              zone.name === "Canarias" ? { ...zone, id: undefined, name: "Shop", rates: [] } : zone,
            )
            .map((zone) => ({
              ...zone,
              rates: zone.rates.length
                ? zone.rates
                : [{ name: "Envío", price: 1, free_from: null, is_example: false }],
            })),
        })),
      ).rejects.toMatchObject(refused(400, "Shop"));

      expect(await read()).toEqual(before);
      expect(await shop.offers(IN_TENERIFE, 1)).toHaveLength(2);
    });

    it("does not overwrite the work of another Operator", async () => {
      const { revision } = await read();
      const cheaper = changeZone("Canarias", ({ rates }) => ({
        rates: rates.map((rate) => ({ ...rate, price: 3 })),
      }));
      await save(cheaper);

      await expect(save(cheaper, revision)).rejects.toMatchObject(
        refused(400, "Somebody else changed these settings"),
      );
    });

    it("writes the address and the hours of the shop in the emails", async () => {
      const { settings } = await save(({ pickup, ...others }) => ({
        ...others,
        pickup: pickup && {
          ...pickup,
          address: { street: "Calle Nueva 8", postal_code: "38202", city: "La Laguna" },
          opening_hours: "Lunes a viernes, 9:30 a 20:00\nSábados, 10:00 a 14:00",
        },
      }));
      expect(settings.pickup?.address?.street).toBe("Calle Nueva 8");

      await shop.buy("hours@example.com", IN_TENERIFE, "Recogida en la tienda");
      expect((await shop.emailAbout("hours@example.com", "pedido")).text).toContain(
        "Recogida en la tienda\nMIZONA ECOLÓGICA\nCalle Nueva 8\n38202 La Laguna\nLunes a viernes, 9:30 a 20:00\nSábados, 10:00 a 14:00",
      );
    });

    it("stops and starts the pickup", async () => {
      const offered = (is_offered: boolean) =>
        save(({ pickup, ...others }) => ({
          ...others,
          pickup: pickup && { ...pickup, is_offered },
        }));

      await offered(false);
      expect((await shop.offers(IN_TENERIFE, 1)).map(({ name }) => name)).toEqual([
        "Envío a domicilio",
      ]);
      await offered(true);
      expect(await shop.offers(IN_TENERIFE, 1)).toHaveLength(2);
    });

    it("takes no new payment during a pause, and finishes one that already started", async () => {
      const paused = (until: string | null) =>
        save((settings) => ({ ...settings, pause: { until } }));
      const started = await shop.startBuying(
        "before@example.com",
        IN_TENERIFE,
        "Envío a domicilio",
      );

      await paused("2999-01-07");
      expect(await shop.checkout()).toMatchObject({ is_open: false, reopens_on: "2999-01-07" });
      await expect(
        shop.startBuying("during@example.com", IN_TENERIFE, "Envío a domicilio"),
      ).rejects.toMatchObject({
        message: "The shop takes no new Orders until January 7, 2999.",
      });
      expect((await started.pay()).display_id).toEqual(expect.any(Number));

      const { settings } = await paused("2020-01-07");
      expect(settings.pause).toBeNull();
      expect(await shop.checkout()).toEqual({
        is_open: true,
        reopens_on: null,
        no_delivery_to: [],
      });
    });

    it("refuses the page of Medusa that turns each Province into the whole country", async () => {
      const { data } = await api.get(
        "/admin/stock-locations?fields=*fulfillment_sets,*fulfillment_sets.service_zones",
        operator,
      );
      const sets: ReadonlyArray<{
        id: string;
        type: string;
        service_zones: Array<{ id: string }>;
      }> = data.stock_locations[0].fulfillment_sets;
      const shipping = sets.find(({ type }) => type === "shipping");

      await expect(
        api.post(
          `/admin/fulfillment-sets/${shipping?.id}/service-zones/${shipping?.service_zones[0]?.id}`,
          { geo_zones: [{ type: "country", country_code: "es" }] },
          operator,
        ),
      ).rejects.toMatchObject(refused(400, "Use Settings, Shipping & checkout."));
    });
  },
});
