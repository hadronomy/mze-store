import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, generateEntityId } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import {
  createProductTypesWorkflow,
  createTaxRateRulesWorkflow,
  deleteTaxRateRulesWorkflow,
} from "@medusajs/medusa/core-flows";
import { Taxes } from "@mze-store/catalog";
import { country, provinces } from "@mze-store/territory/spain";
import { readCheckout } from "~/checkout/read-settings";
import { problemsOf } from "~/checkout/settings";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import { onlyCreated } from "~/territory/created";
import { saveCheckoutSettingsWorkflow } from "~/workflows/save-checkout-settings";
import {
  createTaxRateWithAudit,
  updateTaxRateWithAudit,
} from "~/workflows/tax-rate-audit-operations";

/*
 * Medusa's side of the taxes that Odoo decides.
 *
 * A Tax Class is a Product Type with a rule on one Tax Rate in each Tax Region.
 * Medusa can also have a rule for each Product. It loads all rules of a rate for
 * every price that it shows, so that one gets slower with each Product.
 */

const StoredRate = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string().nullish(),
  rate: z.coerce.number(),
  is_default: z.boolean(),
  rules: z.array(z.object({ id: z.string(), reference: z.string(), reference_id: z.string() })),
});
type StoredRate = z.infer<typeof StoredRate>;

const StoredRegions = z.array(
  z.object({
    id: z.string(),
    province_code: z.string().nullish(),
    tax_rates: z.array(StoredRate),
  }),
);

/** The Tax Regions of the shop, with their Tax Rates and rules. */
export type TaxBook = ReadonlyArray<{
  readonly id: string;
  readonly place: Taxes.Place;
  readonly rates: ReadonlyArray<StoredRate>;
}>;

export async function readTaxBook(container: MedusaContainer): Promise<TaxBook> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "tax_region",
    fields: ["id", "province_code", "tax_rates.*", "tax_rates.rules.*"],
    filters: { country_code: country },
  });

  return StoredRegions.parse(data).map(({ id, province_code: province, tax_rates: rates }) => ({
    id,
    place: Taxes.Place.make(province ?? country),
    rates,
  }));
}

/** Each Tax Region with its Provinces. The one of the country has those that no other one names. */
export const regionsOf = (book: TaxBook): ReadonlyArray<Taxes.Region> => {
  const own = new Set<string>(book.map(({ place }) => place));

  return book.map(({ place }) => ({
    place,
    provinces:
      place === country ? provinces.flatMap(({ code }) => (own.has(code) ? [] : code)) : [place],
  }));
};

const isFor =
  (reference: "product" | "product_type", id: string | null | undefined) => (rate: StoredRate) =>
    rate.rules.some((rule) => rule.reference === reference && rule.reference_id === id);

/**
 * The taxes that Medusa charges for a Product by a rule, as it finds them: one
 * for the Product itself wins over one for its type. Two of the same kind leave
 * the choice to chance, so that place counts as having none.
 */
export const taxesOf = (
  book: TaxBook,
  { id, type_id: type }: { readonly id: string; readonly type_id?: string | null },
): Taxes.TaxClass | undefined => {
  const entries = book.flatMap(({ place, rates }) => {
    const own = rates.filter(isFor("product", id));
    const [rate, ...others] = own.length > 0 ? own : rates.filter(isFor("product_type", type));

    return rate && others.length === 0
      ? [[place, { name: rate.name, percent: rate.rate }] as const]
      : [];
  });

  return entries.length === 0 ? undefined : Object.fromEntries(entries);
};

const ODOO = { kind: "system", id: "odoo" } as const;
const newOperation = () => ({ actor: ODOO, operationId: generateEntityId(undefined, "odootax") });
const codeOf = ({ name, percent }: Taxes.Tax) => `${name.toLowerCase()}-${percent}`;

/** Finds or makes the Tax Rate for one tax, and puts right what somebody changed by hand. */
async function rateFor(
  container: MedusaContainer,
  { id: tax_region_id, rates }: TaxBook[number],
  tax: Taxes.Tax,
): Promise<Pick<StoredRate, "id" | "rules">> {
  const code = codeOf(tax);
  const wanted = { name: tax.name, rate: tax.percent };
  const stored = rates.find((rate) => !rate.is_default && rate.code === code);
  if (!stored) {
    const { id } = await createTaxRateWithAudit(container, {
      data: { ...wanted, tax_region_id, code },
      ...newOperation(),
    });

    return { id, rules: [] };
  }
  if (stored.name !== wanted.name || stored.rate !== wanted.rate) {
    await updateTaxRateWithAudit(container, { id: stored.id, data: wanted, ...newOperation() });
  }

  return stored;
}

async function typeFor(container: MedusaContainer, value: string): Promise<string> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product_type",
    fields: ["id"],
    filters: { value },
  });
  if (data[0]) {
    return data[0].id;
  }
  const { result } = await createProductTypesWorkflow(container).run({
    input: { product_types: [{ value }] },
  });

  return onlyCreated(result, "Product Type").id;
}

/** Makes Medusa charge this Tax Class for a Product Type, and answers with the ID of the type. */
async function bringClass(container: MedusaContainer, taxClass: Taxes.TaxClass): Promise<string> {
  const book = await readTaxBook(container);
  const type = await typeFor(container, Taxes.titleOf(taxClass));
  const isOfType = isFor("product_type", type);
  const missing: Array<{ tax_rate_id: string; reference: string; reference_id: string }> = [];
  const stray: Array<string> = [];
  for (const region of book) {
    const tax = taxClass[region.place];
    const rate = tax && (await rateFor(container, region, tax));
    if (rate && !region.rates.some((stored) => stored.id === rate.id && isOfType(stored))) {
      missing.push({ tax_rate_id: rate.id, reference: "product_type", reference_id: type });
    }
    stray.push(
      ...region.rates
        .filter(({ id }) => id !== rate?.id)
        .flatMap(({ rules }) => rules)
        .filter(({ reference, reference_id: id }) => reference === "product_type" && id === type)
        .map(({ id }) => id),
    );
  }
  if (stray.length > 0) {
    await deleteTaxRateRulesWorkflow(container).run({ input: { ids: stray } });
  }
  if (missing.length > 0) {
    await createTaxRateRulesWorkflow(container).run({ input: { rules: missing } });
  }

  return type;
}

/**
 * Brings the Tax Classes of these Products, and answers with the Product Type
 * for each title.
 */
export async function bringClasses(
  container: MedusaContainer,
  products: ReadonlyArray<{ readonly id: string; readonly taxes?: Taxes.TaxClass }>,
): Promise<ReadonlyMap<string, string>> {
  const classes = new Map(
    products.flatMap(({ taxes }) => (taxes ? [[Taxes.titleOf(taxes), taxes] as const] : [])),
  );
  const types = new Map<string, string>();
  for (const [title, taxClass] of classes) {
    types.set(title, await bringClass(container, taxClass));
  }

  // A rule that somebody made for the Product itself would win over its class.
  const ids = new Set(products.map(({ id }) => id));
  const own = (await readTaxBook(container))
    .flatMap(({ rates }) => rates)
    .flatMap(({ rules }) => rules)
    .filter(({ reference, reference_id: id }) => reference === "product" && ids.has(id));
  if (own.length > 0) {
    await deleteTaxRateRulesWorkflow(container).run({ input: { ids: own.map(({ id }) => id) } });
  }

  return types;
}

/**
 * Follows what Odoo says about the places of the shop: the tax of a delivery,
 * which is the default rate of each Tax Region, and the Provinces with no tax.
 */
export async function followPlaces(
  container: MedusaContainer,
  { delivery, untaxed }: Pick<Taxes.Rules, "delivery" | "untaxed">,
): Promise<void> {
  const changes = (await readTaxBook(container)).flatMap(({ place, rates }) => {
    const tax = delivery[place];
    const stored = rates.find((rate) => rate.is_default);

    return tax && stored && stored.rate !== tax.percent ? [{ id: stored.id, tax }] : [];
  });
  if (changes.length > 0) {
    const { response: before } = await readCheckout(container);
    for (const { id, tax } of changes) {
      await updateTaxRateWithAudit(container, {
        id,
        data: { name: tax.name, code: codeOf(tax), rate: tax.percent },
        ...newOperation(),
      });
    }
    // An Operator typed each delivery price with the tax inside, and a Shopper
    // must still pay that price.
    const { response: after } = await readCheckout(container);
    if (problemsOf(before.settings, after.taxes).length === 0) {
      await saveCheckoutSettingsWorkflow(container).run({
        input: { revision: after.revision, settings: before.settings },
      });
    }
  }

  await container.resolve<OdooModuleService>(ODOO_MODULE).noteUntaxed(untaxed);
}
