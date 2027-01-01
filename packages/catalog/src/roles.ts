import { Array, Result, Schema } from "effect";

/** What an Odoo attribute is in the shop. */
export const Role = Schema.Literals([
  /** Each value is a Product with its own page. */
  "own",
  /** A Shopper selects a value on the page. */
  "choice",
  /** It sorts the values of a choice, because that choice decides it. */
  "heading",
]);
export type Role = typeof Role.Type;

/** How a Shopper sees the values of a choice. */
export const Look = Schema.Literals(["colours", "photos", "buttons", "list"]);
export type Look = typeof Look.Type;

export const Decision = Schema.Struct({
  role: Role,
  /** Only for a choice. Without one, the values decide. */
  look: Schema.optionalKey(Look),
});
export interface Decision extends Schema.Schema.Type<typeof Decision> {}

/** The decisions of an Operator, by attribute ID. An attribute without one is a choice. */
export const Roles = Schema.Record(Schema.String, Decision);
export type Roles = typeof Roles.Type;

export const Attribute = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  values: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      color: Schema.optionalKey(Schema.String),
    }),
  ),
});
export interface Attribute extends Schema.Schema.Type<typeof Attribute> {}

/**
 * What tells the Variants of one Odoo Product apart. It is small and plain, so
 * that the import, the API and the admin panel can all work with it.
 */
export const Facts = Schema.Struct({
  name: Schema.String,
  attributes: Schema.Array(Attribute),
  variants: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      /** Attribute ID to value ID. */
      values: Schema.Record(Schema.String, Schema.String),
    }),
  ),
});
export interface Facts extends Schema.Schema.Type<typeof Facts> {}
type FactVariant = Facts["variants"][number];

/** How a Shopper selects one option. */
export const Selector = Schema.Struct({
  look: Look,
  /** Value to its colour, such as `#b5651d`. */
  colors: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  /** Value to the heading that it stands under. */
  headings: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
export interface Selector extends Schema.Schema.Type<typeof Selector> {}

export interface Choice {
  readonly title: string;
  readonly values: ReadonlyArray<string>;
  readonly selector: Selector;
}

/** One Product of the shop. */
export interface Part {
  /** The values that make it a Product of its own, by ID. Empty when nothing divides the Odoo Product. */
  readonly key: string;
  /** The same values, as a Shopper reads them. */
  readonly names: ReadonlyArray<string>;
  readonly choices: ReadonlyArray<Choice>;
  readonly variants: ReadonlyArray<{
    /** Its place in the facts. */
    readonly index: number;
    /** Option title to value. */
    readonly choice: Readonly<Record<string, string>>;
  }>;
}

/** More values than this are easier to find in a list. */
const MOST_BUTTONS = 8;

export const roleOf = (roles: Roles, { id }: Pick<Attribute, "id">): Role =>
  roles[id]?.role ?? "choice";

const spaced = (text: string) => text.trim().replaceAll(/\s+/gu, " ");

/** The attribute as a Shopper reads it. Odoo has many, so their names start with a brand: “Khadi/Tono”. */
export const titleOf = ({ name }: Pick<Attribute, "name">): string =>
  spaced(name.split("/").at(-1) ?? "") || name;

const titlesOf = (attributes: ReadonlyArray<Attribute>): ReadonlyMap<string, string> => {
  const count = Map.groupBy(attributes, titleOf);
  return new Map(
    attributes.map((attribute) => {
      const title = titleOf(attribute);
      return [attribute.id, count.get(title)?.length === 1 ? title : spaced(attribute.name)];
    }),
  );
};

const nameIn = ({ id, values }: Attribute, variant: FactVariant): string | undefined => {
  const taken = values.find((value) => value.id === variant.values[id]);
  return taken && spaced(taken.name);
};

const DASH = / [—–] /u;

/**
 * The value without what the other attributes say already: “Melon — Mii 600 ml”
 * is “Melon” when the type is “Mii” and the size is “600 ml”.
 */
const shortNames = (
  attribute: Attribute,
  attributes: ReadonlyArray<Attribute>,
  variants: ReadonlyArray<FactVariant>,
): ReadonlyMap<string, string> => {
  const others = attributes.filter(({ id }) => id !== attribute.id);
  const repeats = (part: string, variant: FactVariant) =>
    others
      .flatMap((other) => nameIn(other, variant)?.toLowerCase() ?? [])
      .toSorted((one, other) => other.length - one.length)
      .reduce((rest, said) => rest.replaceAll(said, ""), part.toLowerCase())
      .trim() === "";

  return new Map(
    attribute.values.map(({ id, name }) => {
      const users = variants.filter(({ values }) => values[attribute.id] === id);
      const parts = spaced(name)
        .split(DASH)
        .filter((part) => users.length === 0 || !users.every((variant) => repeats(part, variant)));
      return [id, parts.join(" — ") || spaced(name)];
    }),
  );
};

/** The heading of each value of a choice, when the choice decides it. */
const decidedBy = (
  choice: Attribute,
  heading: Attribute,
  variants: ReadonlyArray<FactVariant>,
  nameOf: (valueId: string) => string,
): Readonly<Record<string, string>> | undefined => {
  const found = Map.groupBy(variants, ({ values }) => nameOf(values[choice.id] ?? ""));
  const pairs = [...found].map(
    ([value, users]) => [value, new Set(users.map((variant) => nameIn(heading, variant)))] as const,
  );
  return pairs.every(([, headings]) => headings.size === 1)
    ? Object.fromEntries(
        pairs.flatMap(([value, [name]]) => (name === undefined ? [] : [[value, name]])),
      )
    : undefined;
};

const automaticLook = (values: ReadonlyArray<string>, colors: Readonly<Record<string, string>>) => {
  if (values.every((value) => value in colors)) {
    return "colours";
  }
  return values.length > MOST_BUTTONS ? "list" : "buttons";
};

/** The attributes that some Variant uses. Odoo also keeps them for old Variants. */
export const inUse = ({ attributes, variants }: Facts): ReadonlyArray<Attribute> =>
  attributes.flatMap((attribute) => {
    const values = attribute.values.filter((value) =>
      variants.some((variant) => variant.values[attribute.id] === value.id),
    );
    return values.length === 0 ? [] : [{ ...attribute, values }];
  });

/** Whether this attribute can be a heading: some choice must decide it. */
export const canBeHeading = (facts: Facts, roles: Roles, attribute: Attribute): boolean =>
  inUse(facts).some(
    (other) =>
      other.id !== attribute.id &&
      roleOf(roles, other) === "choice" &&
      decidedBy(other, attribute, facts.variants, (id) => id) !== undefined,
  );

/**
 * Decides which Products of the shop stand for one Odoo Product, and what a
 * Shopper chooses on each page. A failure says what to correct.
 */
export const arrange = (facts: Facts, roles: Roles): Result.Result<ReadonlyArray<Part>, string> =>
  Result.gen(function* () {
    const attributes = inUse(facts);
    yield* distinct(attributes, "Two attributes have the name");
    for (const attribute of attributes) {
      yield* distinct(
        attribute.values,
        `The attribute “${attribute.name}” has two values with the name`,
      );
    }
    yield* complete(facts, attributes);

    const titles = titlesOf(attributes);
    const headings = attributes.filter((attribute) => roleOf(roles, attribute) === "heading");
    const impossible = headings.find((attribute) => !canBeHeading(facts, roles, attribute));
    if (impossible) {
      return yield* Result.fail(
        `“${titles.get(impossible.id)}” cannot be a heading, because no choice decides it. Make it a choice.`,
      );
    }

    const own = attributes.filter((attribute) => roleOf(roles, attribute) === "own");
    const choices = attributes.filter((attribute) => roleOf(roles, attribute) === "choice");
    const groups = Map.groupBy(
      facts.variants.map((variant, index) => ({ variant, index })),
      ({ variant }) => own.map(({ id }) => variant.values[id]).join("-"),
    );

    return yield* Result.all(
      [...groups].map(([key, members]) =>
        Result.gen(function* () {
          const variants = members.map(({ variant }) => variant);
          const tidy = new Map(
            choices.map((attribute) => [attribute.id, shortNames(attribute, attributes, variants)]),
          );
          const isClear = areDistinct(
            variants.map(({ values }) =>
              choices.map(({ id }) => tidy.get(id)?.get(values[id] ?? "")).join("\n"),
            ),
          );
          const valueIn = (attribute: Attribute, { values }: FactVariant) => {
            const id = values[attribute.id] ?? "";
            return (
              (isClear ? tidy.get(attribute.id)?.get(id) : undefined) ??
              spaced(attribute.values.find((value) => value.id === id)?.name ?? "")
            );
          };
          const chosen = members.map(({ variant, index }) => ({
            index,
            choice: Object.fromEntries(
              choices.map((attribute) => [
                titles.get(attribute.id) ?? attribute.name,
                valueIn(attribute, variant),
              ]),
            ),
          }));
          yield* toldApart(chosen.map(({ choice }) => Object.values(choice).join(" / ")));

          return {
            key,
            names: own.flatMap((attribute) =>
              Array.fromNullishOr(variants[0] && nameIn(attribute, variants[0])),
            ),
            choices: choices.map((attribute): Choice => {
              const used = attribute.values.flatMap((value) => {
                const user = variants.find(({ values }) => values[attribute.id] === value.id);
                return user ? [{ ...value, label: valueIn(attribute, user) }] : [];
              });
              const values = [...new Set(used.map(({ label }) => label))];
              const colors = Object.fromEntries(
                used.flatMap(({ label, color }) => (color === undefined ? [] : [[label, color]])),
              );
              const labels = new Map(used.map(({ id, label }) => [id, label]));
              const under = headings
                .map((heading) =>
                  decidedBy(attribute, heading, variants, (id) => labels.get(id) ?? id),
                )
                .find((found) => found !== undefined && new Set(Object.values(found)).size > 1);

              return {
                title: titles.get(attribute.id) ?? attribute.name,
                values,
                selector: {
                  look: roles[attribute.id]?.look ?? automaticLook(values, colors),
                  ...(Object.keys(colors).length === 0 ? null : { colors }),
                  ...(under ? { headings: under } : null),
                },
              };
            }),
            variants: chosen,
          } satisfies Part;
        }),
      ),
    );
  });

const areDistinct = (names: ReadonlyArray<string>) => new Set(names).size === names.length;

const distinct = (
  named: ReadonlyArray<{ readonly name: string }>,
  problem: string,
): Result.Result<void, string> => {
  const twice = named.find(
    ({ name }, index) => named.findIndex((other) => other.name === name) !== index,
  );
  return twice ? Result.fail(`${problem} “${twice.name}”. Rename one in Odoo.`) : Result.void;
};

const complete = (
  { variants }: Facts,
  attributes: ReadonlyArray<Attribute>,
): Result.Result<void, string> => {
  const [gap] = variants.flatMap((variant) =>
    attributes.flatMap((attribute) =>
      nameIn(attribute, variant) === undefined ? [{ variant, attribute }] : [],
    ),
  );
  return gap
    ? Result.fail(
        `The Variant “${gap.variant.name}” has no value for “${gap.attribute.name}”. Complete it in Odoo.`,
      )
    : Result.void;
};

const toldApart = (titles: ReadonlyArray<string>): Result.Result<void, string> => {
  const [title, twins] =
    Object.entries(Array.groupBy(titles, (one) => one)).find(([, same]) => same.length > 1) ?? [];
  if (title === undefined || twins === undefined) {
    return Result.void;
  }
  return Result.fail(
    title === ""
      ? `Nothing tells its ${twins.length} Variants apart. Archive the extra ones in Odoo.`
      : `${twins.length} Variants are all “${title}”. Archive the extra ones in Odoo.`,
  );
};

const MEASURE = /^\d+(?:[.,]\d+)?\s*(?:ml|cl|l|g|gr|kg|cm|mm|m|%)$/iu;
const isMeasured = ({ values }: Attribute) => values.every(({ name }) => MEASURE.test(name.trim()));

/** Plain words, without accents and plurals: “Suplementos” and “SUPLEMENTO” are one. */
const wordsOf = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^\p{Letter}\p{Number}]+/u)
    .map((word) => word.replace(/s$/u, ""))
    .filter((word) => word.length > 2 && word !== "tipo");

const decided = (attributes: ReadonlyArray<Attribute>, role: Role): Roles =>
  Object.fromEntries(attributes.map(({ id }) => [id, { role }]));

/** Each scent of an essential oil is another plant. */
const ESSENTIAL_OIL = "esencial";

/**
 * Reads the roles from the names, for an Operator to accept.
 *
 * An attribute that is called like the Product lists different goods:
 * “Suplemento” in “Suplemento alimenticio Solaray”. A size never does.
 */
export const suggest = (facts: Facts): Roles => {
  const attributes = inUse(facts).filter(({ values }) => values.length > 1);
  const product = new Set(wordsOf(facts.name));
  const isGoods = (attribute: Attribute) => {
    const words = wordsOf(titleOf(attribute));
    return (
      !isMeasured(attribute) &&
      ((words.length > 0 && words.every((word) => product.has(word))) ||
        (product.has(ESSENTIAL_OIL) && words.some((word) => word === "olor" || word === "aroma")))
    );
  };
  const goods = attributes.filter(isGoods);
  const others = attributes.filter((attribute) => !isGoods(attribute));
  const isHeading = (attribute: Attribute) =>
    !isMeasured(attribute) &&
    others.some((choice) => {
      const names = shortNames(choice, attributes, facts.variants);
      return (
        choice.values.length > attribute.values.length &&
        decidedBy(choice, attribute, facts.variants, (id) => names.get(id) ?? id) !== undefined
      );
    });

  return { ...decided(goods, "own"), ...decided(others.filter(isHeading), "heading") };
};
