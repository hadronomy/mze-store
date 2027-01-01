import { arrange, inUse, roleOf, suggest, titleOf } from "@mze-store/catalog/roles";
import type { Attribute, Decision, Facts, Role, Roles } from "@mze-store/catalog/roles";
import { Result } from "effect";
import type { OdooProductRoles } from "../../api/admin/catalog/types";

const listed = new Intl.ListFormat("en");
const counted = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"}`;

/** An attribute without a decision is a choice, so a plain choice is not worth a decision. */
export const withDecision = (roles: Roles, { id }: Attribute, decision: Decision): Roles => {
  const { [id]: _before, ...others } = roles;

  return decision.role === "choice" && decision.look === undefined
    ? others
    : { ...others, [id]: decision };
};

export const withRole = (roles: Roles, attribute: Attribute, role: Role): Roles =>
  withDecision(roles, attribute, { role });

/** The attributes that two sets of roles do not agree about. */
export const changedIn = (
  attributes: ReadonlyArray<Attribute>,
  one: Roles,
  other: Roles,
): ReadonlyArray<Attribute> =>
  attributes.filter(
    (attribute) =>
      roleOf(one, attribute) !== roleOf(other, attribute) ||
      one[attribute.id]?.look !== other[attribute.id]?.look,
  );

/** The suggested roles that the Operator does not have yet. */
export const openSuggestions = (facts: Facts, roles: Roles): ReadonlyMap<string, Role> =>
  new Map(
    Object.entries(suggest(facts)).flatMap(([id, { role }]) =>
      roleOf(roles, { id }) === role ? [] : [[id, role] as const],
    ),
  );

/**
 * The same decision about the same attributes on other Odoo Products. One where
 * it is not possible is not there.
 */
export const spread = (
  sharing: ReadonlyArray<OdooProductRoles>,
  changed: ReadonlyArray<Attribute>,
  roles: Roles,
): ReadonlyArray<OdooProductRoles> =>
  sharing.flatMap((product) => {
    const attributes = inUse(product.facts);
    const shared = changed.filter(({ id }) => attributes.some((attribute) => attribute.id === id));
    const next = shared.reduce(
      (decided, attribute) =>
        withDecision(decided, attribute, roles[attribute.id] ?? { role: "choice" }),
      product.roles,
    );

    return changedIn(attributes, next, product.roles).length > 0 &&
      Result.isSuccess(arrange(product.facts, next))
      ? [{ ...product, roles: next }]
      : [];
  });

interface Page {
  readonly part: string;
  readonly title: string;
}

/** What the roles do, in words. */
export const resultOf = (
  facts: Facts,
  roles: Roles,
): Result.Result<
  { readonly summary: string; readonly shopper: string; readonly pages: ReadonlyArray<Page> },
  string
> =>
  Result.map(arrange(facts, roles), (parts) => {
    const choices = new Map(
      parts.flatMap(({ choices: all }) =>
        all.flatMap(({ title, values, selector }) =>
          values.length > 1 ? [[title, selector.headings !== undefined] as const] : [],
        ),
      ),
    );
    const headings = inUse(facts).flatMap((attribute) =>
      roleOf(roles, attribute) === "heading" ? titleOf(attribute).toLowerCase() : [],
    );
    const under =
      headings.length > 0 && [...choices.values()].some(Boolean)
        ? `, under headings for ${listed.format(headings)}`
        : "";

    return {
      summary: `${counted(facts.variants.length, "Variant")} ${
        parts.length === 1 ? "make 1 Product" : `become ${parts.length} Products`
      }.`,
      shopper:
        choices.size === 0
          ? "A Shopper has nothing to choose on the page."
          : `A Shopper chooses ${listed.format([...choices.keys()].map((title) => title.toLowerCase()))}${under}.`,
      pages: parts.map(({ key, names }) => ({
        part: key,
        title: [facts.name, ...names].join(" "),
      })),
    };
  });
