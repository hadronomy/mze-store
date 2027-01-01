import { CatalogBatchRequestSchema } from "@mze-store/odoo-bridge";
import type { CatalogBatchEncoded, StockReadingEncoded } from "@mze-store/odoo-bridge";
import { Schema } from "effect";
import { setTimeout as sleep } from "node:timers/promises";

const BRIDGE_PATH = "/json/2/mze.medusa.bridge/";
const WRITTEN_AT = "2026-08-08T11:40:28Z";

export type OdooItem = CatalogBatchEncoded["items"][number];
type OdooTemplate = OdooItem["template"];
type OdooVariant = OdooItem["variants"][number];

/** The tax that the shop's own Province puts inside an Odoo price. */
export const IGIC_INCLUDED: OdooTemplate["taxes"][number] = {
  amount: "7.0000",
  amount_type: "percent",
  id: 1,
  include_base_amount: false,
  is_base_affected: true,
  name: "IGIC 7%",
  parent_tax_id: null,
  price_included: true,
  sequence: 1,
};

/** An Odoo Variant. `values` lists the attribute value IDs that it takes. */
export function odooVariant(
  id: number,
  { values = {}, ...changes }: Partial<OdooVariant> & { values?: Record<number, number> } = {},
): OdooVariant {
  return {
    active: true,
    attribute_values: Object.entries(values).map(([attributeId, valueId]) => ({
      attribute_id: Number(attributeId),
      value_id: valueId,
    })),
    barcode: null,
    default_code: `SKU-${id}`,
    id,
    integration_key: keyOf("9000", id),
    media: [],
    model: "product.product",
    name: `Variant ${id}`,
    price: "10.00",
    price_rule_id: null,
    sale_ok: true,
    write_date: WRITTEN_AT,
    ...changes,
  };
}

export function odooAttribute(
  id: number,
  name: string,
  values: Record<number, string>,
  mode: OdooTemplate["attributes"][number]["variant_creation_mode"] = "always",
): OdooTemplate["attributes"][number] {
  const [first, ...rest] = Object.entries(values).map(([valueId, valueName]) => ({
    id: Number(valueId),
    name: valueName,
    template_value_id: Number(valueId) + 1000,
  }));
  if (!first) {
    throw new Error(`The attribute ${name} needs a value.`);
  }

  return { id, name, values: [first, ...rest], variant_creation_mode: mode };
}

export function odooItem(
  id: number,
  template: Partial<OdooTemplate> = {},
  variants: OdooItem["variants"] = [odooVariant(id * 10)],
): OdooItem {
  return {
    source_revision: { id, write_date: WRITTEN_AT },
    template: {
      active: true,
      attributes: [],
      description: null,
      id,
      integration_key: keyOf("8000", id),
      media: [],
      model: "product.template",
      name: `Product ${id}`,
      sale_ok: true,
      taxes: [],
      write_date: WRITTEN_AT,
      ...template,
    },
    variants,
  };
}

const decodeRequest = Schema.decodeUnknownSync(CatalogBatchRequestSchema);

/**
 * An Odoo that answers from a list in memory.
 *
 * It stands behind `globalThis.fetch`, so the bridge client, its decoding, and
 * its paging all run as they do against the real one.
 */
export function startOdoo() {
  const realFetch = globalThis.fetch;
  const odoo = {
    items: [] as ReadonlyArray<OdooItem>,
    /** The free quantity by Variant ID. `null` stands for a Product that nobody counts. */
    free: {} as Record<number, string | null>,
    /** How often somebody read the stock. */
    stockReadings: 0,
    /** Odoo looks at its stock, and then needs this long to send the answer. */
    slowMs: 0,
    /** A bad gateway. An import asks again for a minute, and a preview does not. */
    isDown: false,
    /** The API key is wrong, so to ask again is no help. */
    refusesKey: false,
    stop: () => {
      globalThis.fetch = realFetch;
    },
  };

  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith(BRIDGE_PATH)) {
      return realFetch(request);
    }
    if (odoo.isDown) {
      return new Response("Bad gateway", { status: 502 });
    }
    if (odoo.refusesKey) {
      return new Response("Unauthorized", { status: 401 });
    }

    if (pathname.endsWith("/read_stock")) {
      odoo.stockReadings += 1;
      const reading = {
        contract_version: "mze.odoo.stock.v1",
        counted_orders: [],
        read_at: WRITTEN_AT,
        variants: odoo.items
          .flatMap(({ variants }) => variants)
          .filter(({ active, sale_ok }) => active && sale_ok)
          .map(({ id, integration_key }) => ({
            integration_key,
            free: id in odoo.free ? (odoo.free[id] ?? null) : "0.0000",
          })),
      } satisfies StockReadingEncoded;
      await sleep(odoo.slowMs);

      return Response.json(reading);
    }

    const { cursor, limit } = decodeRequest(await request.json());
    const start = cursor
      ? odoo.items.findIndex(({ template }) => template.id === cursor.productId) + 1
      : 0;
    const items = odoo.items.slice(start, start + limit);
    const isLast = start + limit >= odoo.items.length;

    return Response.json({
      contract_version: "mze.odoo.catalog.v1",
      items,
      next_cursor: isLast ? null : (items.at(-1)?.source_revision ?? null),
      price_list: { currency: "EUR", id: 1, name: "Public Pricelist" },
      priced_at: WRITTEN_AT,
    } satisfies CatalogBatchEncoded);
  };

  return odoo;
}

const keyOf = (group: string, id: number): string =>
  `00000000-0000-4000-${group}-${String(id).padStart(12, "0")}`;
