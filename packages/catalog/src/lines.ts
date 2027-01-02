import { Equal, HashMap, Option, Schema } from "effect";
import { Product, Variant } from "./listing";
import type { ListingChange, Price, ProductId, Proposal, VariantId } from "./listing";
import * as Offer from "./offer";
import * as Relation from "./relation";
import * as Taxes from "./tax";

export const Kind = Schema.Literals([
  /** A Product that the shop did not have. `after` counts its Variants. */
  "draft",
  "left the shop",
  "came back",
  "new Variant",
  "removed Variant",
  "title",
  /** Too long for a line, so it has no values. */
  "text",
  "Supplier Brand",
  /** Of the Product, or of one Variant. It has no values either. */
  "images",
  "options",
  "SKU",
  "barcode",
  "price",
  /** The Tax Class of the whole Product. */
  "tax",
  /** Odoo asks for what the shop has, so nothing waits any more. Without a Variant, the Product itself stays. */
  "proposal withdrawn",
]);
export type Kind = typeof Kind.Type;

/** One thing that changed, as an Operator reads it. */
export interface Line {
  readonly kind: Kind;
  /** Absent when the line is about the whole Product. */
  readonly variant?: {
    readonly id: VariantId;
    /** Absent when the Product has no options. */
    readonly title?: string;
  };
  readonly before?: string | number;
  readonly after?: string | number;
  /** Odoo asks for this, and the shop does it when an Operator approves. */
  readonly waits?: true;
}

export interface Group {
  readonly product: ProductId;
  /** Known when the Product itself changed. The shop can have a newer one. */
  readonly title?: string;
  readonly lines: ReadonlyArray<Line>;
}

type Values = Pick<Line, "before" | "after" | "waits">;

/** Leaves out what is absent, so that a line can travel as JSON. */
const values = (
  before: string | Price | Proposal | undefined,
  after: string | Price | Proposal | undefined,
): Values => ({
  ...(before === undefined ? null : { before }),
  ...(after === undefined ? null : { after }),
});

const changed = (kind: Kind, before: string | undefined, after: string | undefined) =>
  before === after ? [] : [{ kind, ...values(before, after) }];

const newImages = (before: Pick<Product, "images">, after: Pick<Product, "images">) =>
  Equal.equals(before.images, after.images) ? [] : [{ kind: "images" } as const];

const pricesOf = (before: Variant, after: Variant): ReadonlyArray<Line> => {
  const isNewProposal = after.proposal !== undefined && after.proposal !== before.proposal;
  const isWithdrawn =
    before.proposal !== undefined && after.proposal === undefined && before.price === after.price;
  return [
    ...(before.price === after.price
      ? []
      : [{ kind: "price", ...values(before.price, after.price) } as const]),
    ...(isNewProposal
      ? [{ kind: "price", ...values(after.price, after.proposal), waits: true } as const]
      : []),
    ...(isWithdrawn
      ? [{ kind: "proposal withdrawn", ...values(before.proposal, after.price) } as const]
      : []),
  ];
};

const linesOfVariant = Relation.Edit(Variant).match({
  Added: ({ after }): ReadonlyArray<Line> => [
    after.proposal === undefined
      ? { kind: "new Variant", ...values(undefined, after.price) }
      : { kind: "new Variant", ...values(undefined, after.proposal), waits: true },
  ],
  Changed: ({ before, after }): ReadonlyArray<Line> => [
    ...changed("options", Offer.titleOf(before.choice), Offer.titleOf(after.choice)),
    ...changed("SKU", before.sku, after.sku),
    ...changed("barcode", before.barcode, after.barcode),
    ...pricesOf(before, after),
    ...newImages(before, after),
  ],
  Removed: ({ before }): ReadonlyArray<Line> => [
    { kind: "removed Variant", ...values(before.price, undefined) },
  ],
});

/** The Variant that an edit is about, as it is after it. */
export const variantOf = Relation.Edit(Variant).match({
  Added: ({ after }) => after,
  Changed: ({ after }) => after,
  Removed: ({ before }) => before,
});

type Fate = "draft" | "left the shop" | "came back" | "stayed" | "waits to leave" | "stays now";
const fateOf = Relation.Edit(Product).match({
  Added: (): Fate => "draft",
  Changed: ({ before, after }): Fate => {
    if (after.channel === undefined) {
      return before.channel === undefined ? "stayed" : "left the shop";
    }
    if (before.channel === undefined) {
      return "came back";
    }
    if (after.proposal === before.proposal) {
      return "stayed";
    }
    return after.proposal === undefined ? "stays now" : "waits to leave";
  },
  Removed: (): Fate => "left the shop",
});

const linesOfFate = (fate: Fate): ReadonlyArray<Line> => {
  switch (fate) {
    case "came back":
      return [{ kind: "came back" }];
    case "waits to leave":
      return [{ kind: "left the shop", waits: true }];
    case "stays now":
      return [{ kind: "proposal withdrawn" }];
    default:
      return [];
  }
};

const linesOfInformation = Relation.Edit(Product).match({
  Added: (): ReadonlyArray<Line> => [],
  Changed: ({ before, after }): ReadonlyArray<Line> => [
    ...changed("title", before.title, after.title),
    ...(before.text === after.text ? [] : [{ kind: "text" } as const]),
    ...changed("Supplier Brand", before.supplierBrand?.name, after.supplierBrand?.name),
    ...newImages(before, after),
  ],
  Removed: (): ReadonlyArray<Line> => [],
});

const taxOf = ({ taxes }: Product) => (taxes === undefined ? undefined : Taxes.titleOf(taxes));
const linesOfTax = Relation.Edit(Product).match({
  Added: (): ReadonlyArray<Line> => [],
  Changed: ({ before, after }): ReadonlyArray<Line> => changed("tax", taxOf(before), taxOf(after)),
  Removed: (): ReadonlyArray<Line> => [],
});

const titleOf = Relation.Edit(Product).match({
  Added: ({ after }) => after.title,
  Changed: ({ after }) => after.title,
  Removed: ({ before }) => before.title,
});

/** Every Product that a change touches, itself or in one of its Variants. */
export const productsOf = (change: ListingChange): ReadonlySet<ProductId> =>
  new Set([
    ...HashMap.keys(change.Product),
    ...HashMap.toValues(change.Variant).map((edit) => variantOf(edit).product),
  ]);

const nameOf = ({ id, choice }: Variant) => {
  const title = Offer.nameOf(choice);

  return title === undefined ? { id } : { id, title };
};

/** “50 ml” comes before “250 ml”. */
const inOrder = new Intl.Collator("en", { numeric: true });
export const byTitle = (one: { title?: string }, other: { title?: string }): number =>
  inOrder.compare(one.title ?? "", other.title ?? "");

/** What changed, Product by Product. */
export const of = (change: ListingChange): ReadonlyArray<Group> => {
  const variants = Map.groupBy(HashMap.values(change.Variant), (edit) => variantOf(edit).product);

  return [...productsOf(change)].flatMap((product): ReadonlyArray<Group> => {
    const edits = variants.get(product) ?? [];
    const own = HashMap.get(change.Product, product);
    const title = Option.match(own, {
      onNone: () => null,
      onSome: (edit) => ({ title: titleOf(edit) }),
    });
    const fate = Option.match(own, {
      onNone: (): Fate => "stayed",
      onSome: (edit) => fateOf(edit),
    });
    if (fate === "draft") {
      return [{ product, ...title, lines: [{ kind: fate, after: edits.length }] }];
    }
    if (fate === "left the shop") {
      return [{ product, ...title, lines: [{ kind: fate }] }];
    }

    const lines = [
      ...linesOfFate(fate),
      ...Option.match(own, {
        onNone: () => [],
        onSome: (edit) => [...linesOfInformation(edit), ...linesOfTax(edit)],
      }),
      ...edits
        .map((edit) => ({ edit, variant: nameOf(variantOf(edit)) }))
        .toSorted((one, other) => byTitle(one.variant, other.variant))
        .flatMap(({ edit, variant }) => linesOfVariant(edit).map((line) => ({ ...line, variant }))),
    ];
    return lines.length === 0 ? [] : [{ product, ...title, lines }];
  });
};
