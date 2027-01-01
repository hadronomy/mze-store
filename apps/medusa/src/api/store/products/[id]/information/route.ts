import type { MedusaStoreRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import type { Content, Roles } from "@mze-store/catalog";
import { readProductPage } from "~/catalog/product-page";

/** Who answers for a Product by law. */
export interface StoreCompany {
  readonly name: string;
  readonly address: string | null;
  /** An email address or a website. */
  readonly contact: string | null;
}

/** What a Product page shows and Medusa's own Product does not have. */
export interface StoreProductInformation {
  readonly supplier_brand: {
    readonly id: string;
    readonly name: string;
    readonly maker: StoreCompany | null;
    /** Only when the maker is outside the European Union. */
    readonly responsible_person: StoreCompany | null;
  } | null;
  readonly kind: Content.Kind | null;
  readonly latin_name: string | null;
  /** For search engines. */
  readonly snippet: { readonly title: string; readonly text: string | null };
  /** How a Shopper selects each option of the Product, in the order of the page. */
  readonly choices: ReadonlyArray<Roles.Choice>;
  readonly variants: ReadonlyArray<{
    readonly id: string;
    readonly content: Content.Content | null;
    /** The page shows the price for this amount beside the price. `null` when the law asks for none. */
    readonly measure: Content.Content | null;
  }>;
  /** The other Products of the same Odoo Product. */
  readonly range: ReadonlyArray<{
    readonly id: string;
    readonly handle: string;
    readonly title: string;
    readonly thumbnail: string | null;
    /** What tells it apart in the Range, such as “Rosa”. */
    readonly name: string;
  }>;
}

export interface StoreProductInformationResponse {
  readonly information: StoreProductInformation;
}

/** Tells the storefront what the page of a Published Product shows. */
export async function GET(
  req: MedusaStoreRequest,
  res: MedusaResponse<StoreProductInformationResponse>,
): Promise<void> {
  const information = await readProductPage(
    req.scope,
    req.params["id"] ?? "",
    req.publishable_key_context.sales_channel_ids,
  );
  if (!information) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "The shop does not sell this Product.");
  }

  res.json({ information });
}
