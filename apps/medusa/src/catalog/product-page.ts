import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, ProductStatus } from "@medusajs/framework/utils";
import { Content, Lines, Roles, Snippet } from "@mze-store/catalog";
import { Result } from "effect";
import type {
  StoreCompany,
  StoreProductInformation,
} from "~/api/store/products/[id]/information/route";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { INFORMATION_MODULE } from "~/modules/information";
import type { InformationModuleService } from "~/modules/information";
import { describe, DESCRIBED_FIELDS, readKnown } from "./information";

/** What a Shopper reads on the page of a Product, or nothing when these Sales Channels do not sell it. */
export async function readProductPage(
  container: MedusaContainer,
  id: string,
  channels: ReadonlyArray<string>,
): Promise<StoreProductInformation | undefined> {
  const { parts, arranged } = await readRange(container, id);
  const [known, { data }] = await Promise.all([
    readKnown(container),
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "product",
      fields: [...DESCRIBED_FIELDS, "id", "handle", "thumbnail", "sales_channels.id"],
      filters: { id: [...new Set([id, ...parts.keys()])], status: ProductStatus.PUBLISHED },
    }),
  ]);
  const sold = data.filter(({ sales_channels: linked }) =>
    linked?.some((channel) => channel && channels.includes(channel.id)),
  );
  const product = sold.find((found) => found.id === id);
  if (!product) {
    return undefined;
  }

  const { supplier_brand: brand, kind, latin_name, content, snippet } = describe(product, known);
  const automatic = Snippet.automatic({
    title: product.title,
    supplierBrand: brand?.name,
    text: product.description ?? undefined,
  });

  return {
    supplier_brand: brand && (await withCompanies(container, brand.id)),
    kind,
    latin_name,
    snippet: {
      title: snippet.title ?? automatic.title,
      text: snippet.text ?? automatic.text ?? null,
    },
    choices: arranged.get(parts.get(id) ?? "")?.choices ?? [],
    variants: product.variants.map((variant) => {
      const choice = variant.options.flatMap((option) => option?.value ?? []);
      const pack = Content.ofVariant(choice, content ?? undefined);

      return {
        id: variant.id,
        content: pack ?? null,
        measure: (pack && Content.measureOf(pack, kind)) ?? null,
      };
    }),
    range: sold
      .filter((other) => other.id !== id)
      .map(({ id: other, handle, title, thumbnail, images }) => ({
        id: other,
        handle,
        title,
        // The form of Medusa saves images without a thumbnail.
        thumbnail:
          thumbnail ?? images.toSorted((one, next) => one.rank - next.rank)[0]?.url ?? null,
        name: arranged.get(parts.get(other) ?? "")?.names.join(" ") || title,
      }))
      .toSorted(Lines.byTitle),
  };
}

/** The Products that stand for the same Odoo Product, by ID, and what each part of it is. */
async function readRange(container: MedusaContainer, id: string) {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const [mapping] = await catalog.listCatalogMappings({ kind: "product", medusa_id: id });
  const [mappings, odooProducts] = mapping
    ? await Promise.all([
        catalog.listCatalogMappings({ kind: "product", odoo_key: mapping.odoo_key }),
        catalog.listOdooProducts([mapping.odoo_key]),
      ])
    : [[], []];
  const [odooProduct] = odooProducts;
  const arranged = odooProduct
    ? Result.getOrElse(Roles.arrange(odooProduct.facts, odooProduct.roles), () => [])
    : [];

  return {
    parts: new Map(mappings.map(({ medusa_id, part }) => [medusa_id, part])),
    arranged: new Map(arranged.map((part) => [part.key, part])),
  };
}

const companyOf = (
  name: string | null,
  address: string | null,
  contact: string | null,
): StoreCompany | null => (name === null ? null : { name, address, contact });

const withCompanies = async (container: MedusaContainer, id: string) => {
  const brand = await container
    .resolve<InformationModuleService>(INFORMATION_MODULE)
    .retrieveSupplierBrand(id);

  return {
    id,
    name: brand.name,
    maker: companyOf(brand.maker, brand.maker_address, brand.maker_contact),
    responsible_person: companyOf(
      brand.responsible,
      brand.responsible_address,
      brand.responsible_contact,
    ),
  };
};
