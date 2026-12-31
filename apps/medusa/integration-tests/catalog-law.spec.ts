import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { deleteProductsWorkflow } from "@medusajs/medusa/core-flows";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Import } from "@mze-store/catalog";
import { Effect, Exit, Layer, Random } from "effect";
import * as MedusaHistory from "~/catalog/history";
import * as MedusaShop from "~/catalog/shop";
import type { CatalogModuleService } from "~/modules/catalog";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { OdooModuleService } from "~/modules/odoo";
import { ODOO_MODULE } from "~/modules/odoo";
import * as MedusaOdoo from "~/odoo/connection";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { odooAttribute, odooItem, odooVariant, startOdoo } from "./utils/odoo";
import type { OdooItem } from "./utils/odoo";

jest.setTimeout(120 * 1000);

const ROUNDS = 10;
/** Change it to walk another way. A failure names the round, and the walk repeats exactly. */
const SEED = "catalog-law";

const PRODUCTS = [1, 2, 3, 4];
const SIZES = { 11: "250 ml", 12: "500 ml", 13: "1 l" };
/** Exactly one name for each Variant, so that in most rounds every name moves. */
const NAMES = Array.from({ length: PRODUCTS.length * 3 }, (_, index) => `NAME-${index}`);

type Slots = readonly [number, ...Array<number>];

const oneOf = <A>(...values: readonly [A, ...Array<A>]) =>
  Effect.map(
    Random.nextIntBetween(0, values.length, { halfOpen: true }),
    (index) => values[index] as A,
  );

/** An Odoo catalog where Variants come and go, options change, and SKUs move between Products. */
const randomCatalog = Effect.gen(function* () {
  const names = yield* Random.shuffle(NAMES);

  return yield* Effect.forEach(PRODUCTS, (id) =>
    Effect.gen(function* () {
      const isSold = yield* oneOf(true, true, true, false);
      const title = yield* oneOf("Size", "Volume");
      const slots = yield* oneOf<Slots>([0], [0, 1], [0, 1, 2]);
      const variants = yield* Effect.forEach(slots, (slot) =>
        Effect.gen(function* () {
          const name = names[(id - 1) * 3 + slot] as string;
          return odooVariant(id * 10 + slot, {
            default_code: yield* oneOf(name, name, name, null),
            barcode: yield* oneOf(null, name),
            price: yield* oneOf("5.00", "8.45", "0.00"),
            values: { 1: 11 + slot },
          });
        }),
      );

      return odooItem(
        id,
        { active: isSold, attributes: [odooAttribute(1, title, SIZES)] },
        variants,
      );
    }),
  );
});

/** A Medusa that dies after `queries` queries, wherever the import is at that moment. */
const dyingAfter = (container: MedusaContainer, queries: number): MedusaContainer => {
  let left = queries;

  const resolve = (...args: Parameters<MedusaContainer["resolve"]>) => {
    if (args[0] === ContainerRegistrationKeys.QUERY && left-- <= 0) {
      throw new Error("Medusa died.");
    }
    return container.resolve(...args);
  };

  return Object.create(container, { resolve: { value: resolve } });
};

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    const importInto = (container: MedusaContainer) =>
      Effect.gen(function* () {
        const catalog = getContainer().resolve<CatalogModuleService>(CATALOG_MODULE);
        const { record } = yield* Effect.promise(() => catalog.beginImport("the test"));
        const exit = yield* Import.run().pipe(
          Effect.provide(
            Layer.mergeAll(
              MedusaShop.layer(container),
              MedusaHistory.layer(container, record.id),
              MedusaOdoo.layer(getContainer().resolve<OdooModuleService>(ODOO_MODULE).connection),
            ),
          ),
          Effect.exit,
        );
        yield* Effect.promise(() => catalog.failImport(record.id, "The test needs the next one."));

        return exit;
      });

    const readProducts = async () => {
      const { data } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "product",
          fields: [
            "id",
            "title",
            "sales_channels.id",
            "options.title",
            "variants.sku",
            "variants.barcode",
            "variants.options.value",
            "variants.price_set.prices.amount",
            "variants.inventory_items.inventory.sku",
          ],
        });

      return Object.fromEntries(
        data.map((product) => [
          product.title,
          {
            id: product.id,
            isListed: (product.sales_channels ?? []).some(Boolean),
            options: product.options.map(({ title }) => title),
            variants: product.variants
              .map((variant) => ({
                size: variant.options[0]?.value,
                sku: variant.sku,
                stock: variant.inventory_items?.[0]?.inventory?.sku ?? null,
                barcode: variant.barcode,
                price: variant.price_set?.prices?.[0]?.amount ?? null,
              }))
              .sort((one, other) => String(one.size).localeCompare(String(other.size))),
          },
        ]),
      );
    };

    /** What a Shopper must find for an Odoo Product, worked out without the import's own code. */
    const expected = ({ template, variants }: OdooItem) => ({
      isListed: true,
      options: [template.attributes[0]?.name],
      variants: variants
        .map(({ attribute_values: [taken], default_code: sku, barcode, price }) => ({
          size: SIZES[taken?.value_id as keyof typeof SIZES],
          sku,
          stock: sku,
          barcode,
          price: Number(price) || null,
        }))
        .sort((one, other) => one.size.localeCompare(other.size)),
    });

    it("agrees with Odoo after one complete import, whatever stopped the ones before", async () => {
      await seedTerritory(getContainer(), SPAIN_DECLARATION);
      const odoo = startOdoo();
      const seen = { stopped: 0, retired: 0, checked: 0 };

      const round = Effect.fnUntraced(function* (number: number) {
        odoo.items = yield* randomCatalog;
        const queries = yield* Random.nextIntBetween(4, 14);
        const attempt = yield* importInto(dyingAfter(getContainer(), queries));
        if (Exit.isFailure(attempt) || attempt.value.problems.length > 0) {
          seen.stopped += 1;
        }

        odoo.items = yield* randomCatalog;
        const report = yield* importInto(getContainer());
        const problems = Exit.isSuccess(report) ? report.value.problems : report.cause;
        expect({ number, problems }).toEqual({ number, problems: [] });

        const products = yield* Effect.promise(readProducts);
        for (const item of odoo.items) {
          const product = products[item.template.name];
          if (item.template.active) {
            seen.checked += 1;
            expect({ number, ...product }).toEqual({ number, id: product?.id, ...expected(item) });
          } else if (product) {
            seen.retired += 1;
            expect({ number, isListed: product.isListed }).toEqual({ number, isListed: false });
          }
        }
        const again = yield* importInto(getContainer());
        expect(again).toMatchObject({ value: { created: 0, updated: 0, problems: [] } });

        // Now and then an Operator deletes a Product, and Odoo still sells it.
        const [deleted] = Object.values(products);
        if (deleted && (yield* oneOf(true, false, false, false))) {
          yield* Effect.promise(() =>
            deleteProductsWorkflow(getContainer()).run({ input: { ids: [deleted.id] } }),
          );
        }
      });

      try {
        await Effect.runPromise(
          Effect.forEach(
            Array.from({ length: ROUNDS }, (_, index) => index),
            round,
            {
              discard: true,
            },
          ).pipe(Random.withSeed(SEED)),
        );
      } finally {
        odoo.stop();
      }

      // A walk that never stops an import, or never retires a Product, proves too little.
      expect(seen.stopped).toBeGreaterThan(ROUNDS / 3);
      expect(seen.retired).toBeGreaterThan(3);
      expect(seen.checked).toBeGreaterThan(ROUNDS * 2);
    });
  },
});
