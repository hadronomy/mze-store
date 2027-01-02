import { Button, Checkbox, Label, Text } from "@medusajs/ui";
import {
  arrange,
  canBeHeading,
  inUse,
  Look,
  Role,
  roleOf,
  titleOf,
} from "@mze-store/catalog/roles";
import type { Attribute, Roles } from "@mze-store/catalog/roles";
import { Result } from "effect";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Division } from "../../../api/admin/catalog/types";
import {
  changedIn,
  openSuggestions,
  resultOf,
  spread,
  withDecision,
  withRole,
} from "../../lib/attribute-roles";
import type { CatalogImports } from "../../lib/catalog";
import { Section } from "../section";
import { Segments } from "../segments";
import { Fold } from "./fold";
import { PRESS } from "./motion";

const ROLE_NAMES = {
  own: "Own Product",
  choice: "Choice",
  heading: "Heading",
} as const satisfies Record<Role, string>;
const LOOK_NAMES = {
  colours: "Colours",
  photos: "Photos",
  buttons: "Buttons",
  list: "List",
} as const satisfies Record<Look, string>;

const FEW_PAGES = 6;

const Glyph = ({ children }: { children: ReactNode }) => (
  <svg
    aria-hidden
    width="15"
    height="12"
    viewBox="0 0 15 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.3"
    strokeLinecap="round"
    className="shrink-0 opacity-75"
  >
    {children}
  </svg>
);
const GLYPHS = {
  own: (
    <Glyph>
      <rect x=".7" y="1.2" width="3.6" height="9.6" rx="1" />
      <rect x="5.7" y="1.2" width="3.6" height="9.6" rx="1" />
      <rect x="10.7" y="1.2" width="3.6" height="9.6" rx="1" />
    </Glyph>
  ),
  choice: (
    <Glyph>
      <rect x=".7" y="3.2" width="13.6" height="5.6" rx="2" />
      <rect x="2" y="4.5" width="5" height="3" rx="1" fill="currentColor" stroke="none" />
    </Glyph>
  ),
  heading: (
    <Glyph>
      <path d="M1 1.6h7M4 5h10M4 8h10M4 11h7" />
    </Glyph>
  ),
} as const satisfies Record<Role, ReactNode>;

interface AttributeRolesProps {
  readonly productId: string;
  readonly division: Division;
  readonly imports: CatalogImports;
}

/** What each attribute of an Odoo Product is in the shop, and what that does to its pages. */
export function AttributeRoles({ productId, division, imports }: AttributeRolesProps): ReactNode {
  const { facts, roles: saved, sharing } = division;
  const [draft, setDraft] = useState<Roles | null>(null);
  const [isForOthers, setIsForOthers] = useState(false);
  const roles = draft ?? saved;
  const attributes = inUse(facts);
  const changed = changedIn(attributes, roles, saved);
  const suggestions = openSuggestions(facts, roles);
  const result = resultOf(facts, roles);
  const pages = Result.isSuccess(result) ? result.success.pages : [];
  const others = spread(sharing, changed, roles);
  const save = () =>
    imports.decide(
      [{ odoo_key: division.odoo_key, roles }, ...(isForOthers ? others : [])].map(
        ({ odoo_key: key, roles: decided }) => ({ odoo_key: key, roles: decided }),
      ),
    );

  return (
    <Section
      title="How Shoppers choose"
      note="What each attribute of Odoo is in the shop."
      action={
        suggestions.size > 1 && (
          <Button
            size="small"
            variant="secondary"
            className={PRESS}
            disabled={imports.isBusy}
            onClick={() => setDraft(withSuggestions(roles, attributes, suggestions))}
          >
            Accept {suggestions.size} suggestions
          </Button>
        )
      }
    >
      <ul className="divide-y">
        {attributes.map((attribute) => (
          <AttributeLine
            key={attribute.id}
            attribute={attribute}
            division={division}
            roles={roles}
            suggestion={suggestions.get(attribute.id)}
            isDisabled={imports.isBusy}
            onChange={setDraft}
          />
        ))}
      </ul>
      <div aria-live="polite" className="px-6 py-4">
        {Result.isFailure(result) ? (
          <Text size="small" className="text-ui-fg-error">
            {result.failure}
          </Text>
        ) : (
          <>
            <Text size="small" weight="plus" className="tabular-nums">
              {result.success.summary}
            </Text>
            <Text size="small" className="text-ui-fg-subtle text-pretty">
              {result.success.shopper}
            </Text>
            {pages.length > 1 && (
              <Pages pages={pages} products={division.products} productId={productId} />
            )}
          </>
        )}
      </div>
      <Fold isOpen={changed.length > 0}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-6 py-4">
          <div className="min-w-0 flex-1 basis-64">
            {others.length > 0 ? (
              <ForOthers
                names={others.map((product) => product.facts.name)}
                attributes={changed}
                isSelected={isForOthers}
                onSelect={setIsForOthers}
              />
            ) : (
              pages.length > 1 && (
                <Text size="small" className="text-ui-fg-subtle text-pretty">
                  New Products start as drafts.
                </Text>
              )
            )}
          </div>
          <div className="flex gap-x-2">
            <Button
              size="small"
              variant="secondary"
              className={PRESS}
              disabled={imports.isBusy}
              onClick={() => setDraft(null)}
            >
              Cancel
            </Button>
            <Button
              size="small"
              className={PRESS}
              disabled={Result.isFailure(result)}
              isLoading={imports.isBusy}
              onClick={save}
            >
              Save
            </Button>
          </div>
        </div>
      </Fold>
    </Section>
  );
}

const withSuggestions = (
  roles: Roles,
  attributes: ReadonlyArray<Attribute>,
  suggestions: ReadonlyMap<string, Role>,
) =>
  attributes.reduce((decided, attribute) => {
    const role = suggestions.get(attribute.id);

    return role === undefined ? decided : withRole(decided, attribute, role);
  }, roles);

interface AttributeLineProps {
  readonly attribute: Attribute;
  readonly division: Division;
  readonly roles: Roles;
  readonly suggestion: Role | undefined;
  readonly isDisabled: boolean;
  readonly onChange: (roles: Roles) => void;
}

const AttributeLine = ({
  attribute,
  division: { facts },
  roles,
  suggestion,
  isDisabled,
  onChange,
}: AttributeLineProps): ReactNode => {
  const role = roleOf(roles, attribute);
  const title = titleOf(attribute);
  const values = attribute.values.map(({ name }) => name);
  const hasColors = attribute.values.some(({ color }) => color !== undefined);

  return (
    <li className="px-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-48">
          <Text size="small" leading="compact" weight="plus">
            {title}
          </Text>
          <Text
            size="small"
            leading="compact"
            className="text-ui-fg-subtle mt-1 truncate"
            title={values.join(", ")}
          >
            {values.length === 1 ? values[0] : `${values.length} values: ${values.join(", ")}`}
          </Text>
        </div>
        <Segments
          label={`What ${title} is`}
          value={role}
          isDisabled={isDisabled}
          segments={Role.literals.map((value) => ({
            value,
            label: ROLE_NAMES[value],
            icon: GLYPHS[value],
            refusal:
              value === "heading" && role !== "heading" && !canBeHeading(facts, roles, attribute)
                ? "Only for an attribute that a choice decides, such as the finish of each colour."
                : undefined,
          }))}
          onChange={(value) => onChange(withRole(roles, attribute, value))}
        />
      </div>
      <Fold isOpen={suggestion !== undefined}>
        <div className="flex items-center gap-x-1.5 pt-3">
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {suggestion === undefined ? "" : reasonFor(suggestion, title)}
          </Text>
          <Button
            size="small"
            variant="transparent"
            className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover shrink-0 px-1.5 py-0.5"
            disabled={isDisabled}
            onClick={() => suggestion && onChange(withRole(roles, attribute, suggestion))}
          >
            Accept
          </Button>
        </div>
      </Fold>
      <Fold isOpen={role === "choice" && values.length > 1}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-3 pr-px pb-px">
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            Show as
          </Text>
          <Segments
            label={`How ${title} looks`}
            value={lookOf(facts, roles, attribute)}
            isDisabled={isDisabled}
            segments={Look.literals.map((value) => ({
              value,
              label: LOOK_NAMES[value],
              refusal:
                value === "colours" && !hasColors
                  ? "Odoo has no colours for these values."
                  : undefined,
            }))}
            onChange={(look) => onChange(withDecision(roles, attribute, { role: "choice", look }))}
          />
        </div>
      </Fold>
    </li>
  );
};

const reasonFor = (suggestion: Role, title: string): string =>
  suggestion === "heading"
    ? `Suggestion: a heading, because another attribute decides ${title.toLowerCase()}.`
    : "Suggestion: its own Product, because the values are different goods.";

/** What the Operator chose, or what the shop selects by itself. */
const lookOf = (facts: Division["facts"], roles: Roles, attribute: Attribute): Look => {
  const parts = Result.getOrElse(arrange(facts, roles), () => []);
  const choice = parts
    .flatMap(({ choices }) => choices)
    .find(({ title }) => title === titleOf(attribute) || title === attribute.name);

  return roles[attribute.id]?.look ?? choice?.selector.look ?? "buttons";
};

interface PagesProps {
  readonly pages: ReadonlyArray<{ readonly part: string; readonly title: string }>;
  readonly products: Division["products"];
  readonly productId: string;
}

/** The Products, with a link to each one that the shop has already. */
function Pages({ pages, products, productId }: PagesProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const inShop = new Map(products.map((product) => [product.part, product]));
  const row = ({ part, title }: PagesProps["pages"][number]) => {
    const product = inShop.get(part);

    return (
      <li key={part} className="min-w-0">
        <Text size="small" leading="compact" className="truncate py-1">
          {product === undefined || product.id === productId ? (
            <span className={product ? "font-medium" : "text-ui-fg-subtle"}>
              {product?.title ?? title}
            </span>
          ) : (
            <Link
              to={`/products/${product.id}`}
              className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
            >
              {product.title}
            </Link>
          )}
        </Text>
      </li>
    );
  };

  return (
    <div className="mt-3">
      <ul className="grid gap-x-6 sm:grid-cols-2">{pages.slice(0, FEW_PAGES).map(row)}</ul>
      {pages.length > FEW_PAGES && (
        <>
          <Fold isOpen={isOpen}>
            <ul className="grid gap-x-6 sm:grid-cols-2">{pages.slice(FEW_PAGES).map(row)}</ul>
          </Fold>
          <Button
            size="small"
            variant="transparent"
            className="-ml-2 mt-1"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            {isOpen ? "Show fewer" : `Show all ${pages.length}`}
          </Button>
        </>
      )}
    </div>
  );
}

interface ForOthersProps {
  readonly names: ReadonlyArray<string>;
  readonly attributes: ReadonlyArray<Attribute>;
  readonly isSelected: boolean;
  readonly onSelect: (isSelected: boolean) => void;
}

const listed = new Intl.ListFormat("en");

const ForOthers = ({ names, attributes, isSelected, onSelect }: ForOthersProps): ReactNode => {
  const id = useId();

  return (
    <div className="flex items-start gap-x-2">
      <Checkbox
        id={id}
        checked={isSelected}
        onCheckedChange={(value) => onSelect(value === true)}
      />
      <div className="min-w-0">
        <Label htmlFor={id} size="small" className="cursor-pointer">
          {names.length === 1 ? "Also for 1 other Product" : `Also for ${names.length} others`} with{" "}
          {listed.format(attributes.map(({ name }) => `“${name}”`))}
        </Label>
        <Text size="small" className="text-ui-fg-subtle truncate" title={names.join(", ")}>
          {names.join(", ")}
        </Text>
      </div>
    </div>
  );
};
