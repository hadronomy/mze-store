import type { CatalogBatch, CatalogTemplate, PositionTax } from "@mze-store/odoo-bridge";
import { Equal, Record, Result, Schema } from "effect";

/** Where a tax applies: a country such as `es`, or one Province of it, such as `es-tf`. */
export const Place = Schema.NonEmptyString.pipe(Schema.brand("Place"));
export type Place = typeof Place.Type;

/** One tax, as a receipt shows it: “IGIC 3 %”. */
export const Tax = Schema.Struct({
  name: Schema.NonEmptyString,
  percent: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
});
export interface Tax extends Schema.Schema.Type<typeof Tax> {}

/** The tax of a Product in every place that Odoo has a rule for. Products with the same taxes share it. */
export const TaxClass = Schema.Record(Place, Tax);
export type TaxClass = typeof TaxClass.Type;

/** A Tax Region of the shop, and the Provinces that no other one covers. */
export interface Region {
  readonly place: Place;
  /** Lowercase ISO 3166-2. */
  readonly provinces: ReadonlyArray<string>;
}

export const Untaxed = Schema.Struct({
  province: Schema.String,
  reason: Schema.Literals([
    /** No fiscal position in Odoo covers it. */
    "no rule",
    /** Its Tax Region has the taxes of another fiscal position. */
    "another rule",
    /** Odoo has no tax for the delivery itself. */
    "no delivery tax",
  ]),
});
/** A Province where the shop cannot know the tax that Odoo will ask for. */
export interface Untaxed extends Schema.Schema.Type<typeof Untaxed> {}

type Position = CatalogBatch["fiscalPositions"][number];

/** What Odoo says about the places of the shop. */
export interface Rules {
  readonly positions: ReadonlyMap<Place, Position>;
  readonly delivery: TaxClass;
  readonly untaxed: ReadonlyArray<Untaxed>;
}

export type Answer = Pick<CatalogBatch, "fiscalPositions" | "deliveryTaxes">;

const taxOf = (
  taxes: ReadonlyArray<PositionTax>,
  position: Position | undefined,
): Tax | undefined => {
  const tax = taxes.find(({ positionId }) => positionId === position?.id)?.tax;

  return tax ? { name: tax.name, percent: Number(tax.percent) } : undefined;
};

/**
 * Finds the fiscal position of each Tax Region.
 *
 * A Tax Region has one rate for all its Provinces, and Odoo can treat some of
 * them in another way. The region takes the position that covers most of them,
 * and the others are untaxed until they have a Tax Region of their own.
 */
export const rulesOf = (
  regions: ReadonlyArray<Region>,
  { fiscalPositions, deliveryTaxes }: Answer,
): Rules => {
  const found = regions.map(({ place, provinces }) => {
    const [position] = fiscalPositions
      .map((candidate) => ({
        candidate,
        covered: provinces.filter((province) => candidate.provinces.includes(province)),
      }))
      .filter(({ covered }) => covered.length > 0)
      .toSorted((one, other) => other.covered.length - one.covered.length);
    const delivery = taxOf(deliveryTaxes, position?.candidate);

    return { place, provinces, position, delivery };
  });

  return {
    positions: new Map(
      found.flatMap(({ place, position }) =>
        position === undefined ? [] : [[place, position.candidate] as const],
      ),
    ),
    delivery: Record.fromEntries(
      found.flatMap(({ place, delivery }) => (delivery ? [[place, delivery] as const] : [])),
    ),
    untaxed: found.flatMap(({ provinces, position, delivery }) =>
      provinces.flatMap((province): ReadonlyArray<Untaxed> => {
        if (position?.covered.includes(province)) {
          return delivery ? [] : [{ province, reason: "no delivery tax" }];
        }
        const isElsewhere = fiscalPositions.some((other) => other.provinces.includes(province));
        return [{ province, reason: isElsewhere ? "another rule" : "no rule" }];
      }),
    ),
  };
};

/** Reads the Tax Class of a Product. There is none while Odoo has no rule for any place. */
export const classOf = (
  { positions }: Rules,
  { positionTaxes }: CatalogTemplate,
): Result.Result<TaxClass | undefined, string> => {
  const taxes = [...positions].map(([place, position]) => {
    const tax = taxOf(positionTaxes, position);
    return tax
      ? Result.succeed([place, tax] as const)
      : Result.fail(
          `It needs exactly one percent tax for “${position.name}”. Correct its taxes in Odoo.`,
        );
  });

  return Result.map(Result.all(taxes), (entries) =>
    entries.length === 0 ? undefined : Record.fromEntries(entries),
  );
};

export const labelOf = ({ name, percent }: Tax): string => `${name} ${percent} %`;

/** How a Tax Class is called: “IGIC 3 % · IVA 10 %”. The Provinces come first, and then the rest of the country. */
export const titleOf = (taxClass: TaxClass): string =>
  Object.entries(taxClass)
    .toSorted(
      ([one], [other]) => other.split("-").length - one.split("-").length || (one < other ? -1 : 1),
    )
    .map(([, tax]) => tax)
    .filter((tax, index, all) => index === 0 || !Equal.equals(tax, all[index - 1]))
    .map(labelOf)
    .join(" · ");
