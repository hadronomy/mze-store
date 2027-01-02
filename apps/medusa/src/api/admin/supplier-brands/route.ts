import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { SupplierBrandsResponse } from "~/api/admin/catalog/types";
import { INFORMATION_MODULE } from "~/modules/information";
import type { InformationModuleService } from "~/modules/information";

/** Every Supplier Brand, by name, with the number of its Products. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<SupplierBrandsResponse>,
): Promise<void> {
  const brands = await req.scope
    .resolve<InformationModuleService>(INFORMATION_MODULE)
    .listSupplierBrands({}, { relations: ["products"], order: { name: "ASC" } });

  res.status(200).json({
    supplier_brands: brands.map(({ id, name, products, ...brand }) => ({
      id,
      name,
      maker: brand.maker,
      maker_address: brand.maker_address,
      maker_contact: brand.maker_contact,
      responsible: brand.responsible,
      responsible_address: brand.responsible_address,
      responsible_contact: brand.responsible_contact,
      product_count: products.length,
    })),
  });
}
