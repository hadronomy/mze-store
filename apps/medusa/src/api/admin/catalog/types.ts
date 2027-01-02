import type { Content, Import, Information, Lines, Roles } from "@mze-store/catalog";

/*
 * What the catalog routes answer, for the routes and for the admin pages that
 * read them. Dates are ISO strings. Prices are in the currency of the shop and
 * without tax.
 */

type Problems = Import.Report["problems"];

/** One run of the Catalog Import. */
interface ImportState {
  readonly id: string;
  readonly state: "running" | "done" | "failed";
  /** The import that this one took back. */
  readonly undoes: string | null;
  readonly started_at: string;
  readonly problems: Problems;
  /** Why it stopped. */
  readonly error: string | null;
}

export interface LatestImport extends ImportState, Import.Report {
  /** Nobody asked for it: the shop follows Odoo. */
  readonly is_automatic: boolean;
}

/** The import that a request started. Ask for the latest one to see how it goes. */
export interface StartedImportResponse {
  readonly catalog_import: { readonly id: string };
}

export interface LatestImportResponse {
  readonly catalog_import: LatestImport | null;
}

export type LogLine = Lines.Line & {
  /** What became of what Odoo asked for. Absent when Odoo asked for something else since then. */
  readonly proposal?: "waits" | "approved";
};

export interface LogProduct {
  readonly id: string;
  readonly title: string;
  readonly thumbnail: string | null;
  /** The shop has it now. A preview can name a Product to come, and the log one that is gone. */
  readonly exists: boolean;
  readonly lines: ReadonlyArray<LogLine>;
}

export interface LogEntry extends ImportState {
  /** Nobody asked for it: the shop follows Odoo. */
  readonly is_automatic: boolean;
  readonly operator: string | null;
  readonly can_undo: boolean;
  readonly products: ReadonlyArray<LogProduct>;
  /** How many Products changed. `products` can hold fewer. */
  readonly product_count: number;
}

export interface LogResponse {
  readonly catalog_imports: ReadonlyArray<LogEntry>;
  /** Where the next page starts. `null` at the end of the log. */
  readonly next_offset: number | null;
}

/** One Price Proposal. `null` means no price. */
export interface WaitingPrice {
  readonly variant_id: string;
  readonly product_id: string;
  readonly product_title: string;
  /** `null` when the Product has no options. */
  readonly variant_title: string | null;
  readonly thumbnail: string | null;
  readonly sku: string | null;
  readonly before: number | null;
  readonly after: number | null;
}

/** A Product that Odoo does not sell any more, and that a Shopper can still buy. */
export interface LeavingProduct {
  readonly id: string;
  readonly title: string;
  readonly thumbnail: string | null;
  readonly variant_count: number;
}

export interface CompleteDraft {
  readonly id: string;
  readonly title: string;
  readonly thumbnail: string | null;
  readonly prices: ReadonlyArray<number>;
}

/** Each count is about the whole shop, and each list holds only what the filters ask for. */
export interface OverviewResponse {
  readonly currency_code: string;
  readonly waiting: ReadonlyArray<WaitingPrice>;
  readonly waiting_count: number;
  readonly leaving: ReadonlyArray<LeavingProduct>;
  readonly leaving_count: number;
  readonly drafts: {
    readonly complete: ReadonlyArray<CompleteDraft>;
    readonly complete_count: number;
    readonly incomplete_count: number;
  };
  readonly problems: Problems;
}

export interface PreviewResponse {
  readonly products: ReadonlyArray<LogProduct>;
  readonly product_count: number;
  readonly problems: Problems;
}

/** What a Shopper pays in one place, with the tax inside. */
export interface ShopperPrice {
  /** A Service Zone, or the Provinces of it with this tax. */
  readonly place: string;
  /** `null` where Odoo has no tax, so the shop sells nothing. */
  readonly price: {
    readonly tax: { readonly name: string; readonly percent: number };
    /** The cheapest Variant and the most expensive one. */
    readonly lowest: number;
    readonly highest: number;
    /** The same for 100 ml, or what the law asks for. `null` when it asks for none. */
    readonly unit: {
      readonly measure: Content.Content;
      readonly lowest: number;
      readonly highest: number;
    } | null;
  } | null;
}

/** One Odoo Product, and what an Operator decided about its attributes. */
export interface OdooProductRoles {
  readonly odoo_key: string;
  readonly facts: Roles.Facts;
  readonly roles: Roles.Roles;
}

/** The Products of the shop that stand for one Odoo Product now. */
export interface Division extends OdooProductRoles {
  readonly products: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly status: string;
    /** The key of its part. */
    readonly part: string;
  }>;
  /** The other Odoo Products that have one of these attributes too. */
  readonly sharing: ReadonlyArray<OdooProductRoles>;
}

export interface SupplierBrandName {
  readonly id: string;
  readonly name: string;
}

/** What the shop knows about a Product beside Medusa's own fields, and what Odoo says. */
export interface ProductInformation {
  readonly supplier_brand: SupplierBrandName | null;
  readonly kind: Content.Kind | null;
  readonly latin_name: string | null;
  readonly content: Content.Content | null;
  /** The content of each Variant, when the choices of a Shopper say it. Empty when they do not. */
  readonly choice_contents: ReadonlyArray<Content.Content>;
  /** What an Operator wrote for search engines. `null` where it is automatic. */
  readonly snippet: { readonly title: string | null; readonly text: string | null };
  /** It stands before the others in a list that nobody sorted. */
  readonly is_first: boolean;
  /** What Odoo said last. `null` when no import saw the Product. */
  readonly odoo: {
    readonly title: string;
    readonly text: string | null;
    readonly supplier_brand: SupplierBrandName | null;
    /** The addresses of the files. */
    readonly images: ReadonlyArray<string>;
  } | null;
  /** The fields that an import leaves alone, because an Operator changed them. */
  readonly own: ReadonlyArray<Information.Field>;
  /** Those of them for which Odoo has a new value that nobody looked at. */
  readonly news: ReadonlyArray<Information.Field>;
}

/** One row of the sheet, which has the facts that many Products need. */
export interface SheetProduct extends Omit<ProductInformation, "odoo" | "snippet" | "is_first"> {
  readonly id: string;
  readonly title: string;
  readonly thumbnail: string | null;
  readonly status: string;
  readonly odoo_key: string;
  readonly odoo: Pick<NonNullable<ProductInformation["odoo"]>, "title" | "supplier_brand"> | null;
  /** What the names say. Nobody checked it. */
  readonly hints: Pick<ProductInformation, "supplier_brand" | "kind" | "content">;
}

export interface SheetResponse {
  readonly products: ReadonlyArray<SheetProduct>;
  /** Those with more than one Variant, because the others have nothing to choose. */
  readonly odoo_products: ReadonlyArray<OdooProductRoles>;
}

export interface CatalogProductResponse {
  readonly currency_code: string;
  readonly is_in_odoo: boolean;
  readonly information: ProductInformation;
  /** What it needs before it can be published, such as “an image”. */
  readonly missing: ReadonlyArray<string>;
  readonly waiting: ReadonlyArray<WaitingPrice>;
  readonly waits_to_leave: boolean;
  /** `null` when Odoo does not know the Product, or when it has only one Variant there. */
  readonly division: Division | null;
  /** Nothing while no Variant has a price. */
  readonly shopper_prices: ReadonlyArray<ShopperPrice>;
}

/** A Supplier Brand, with who answers for its Products. */
export interface SupplierBrandDetails extends SupplierBrandName {
  readonly maker: string | null;
  readonly maker_address: string | null;
  readonly maker_contact: string | null;
  readonly responsible: string | null;
  readonly responsible_address: string | null;
  readonly responsible_contact: string | null;
  readonly product_count: number;
}

export interface SupplierBrandsResponse {
  readonly supplier_brands: ReadonlyArray<SupplierBrandDetails>;
}
