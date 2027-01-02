import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import { emitEventStep } from "@medusajs/medusa/core-flows";
import { needsOfPublished, refuseLost } from "~/catalog/publishing";
import { INFORMATION_MODULE } from "~/modules/information";
import { INFORMATION_SAVED, SUPPLIER_BRAND_RENAMED } from "~/modules/information/events";
import type { InformationModuleService } from "~/modules/information";
import type { BrandMaker, InformationEdit, StoredBrand } from "~/modules/information/service";

const saveInformationStep = createStep(
  "save-product-information",
  async (records: ReadonlyArray<InformationEdit>, { container }) => {
    const information = container.resolve<InformationModuleService>(INFORMATION_MODULE);
    const products = records.map(({ product_id }) => product_id);
    const before = await information.listProductInformations({ product_id: products });
    await information.writeInformation(records);

    return new StepResponse(undefined, { before, products });
  },
  async (saved, { container }) => {
    if (!saved) {
      return;
    }
    const { before, products } = saved;
    const information = container.resolve<InformationModuleService>(INFORMATION_MODULE);
    const existed = new Set(before.map(({ product_id }) => product_id));
    const added = await information.listProductInformations(
      { product_id: products.filter((id) => !existed.has(id)) },
      { select: ["id"] },
    );
    await information.deleteProductInformations(added.map(({ id }) => id));
    await information.writeInformation(before);
  },
);

const readNeedsStep = createStep(
  "read-needs-of-published-products",
  async (records: ReadonlyArray<InformationEdit>, { container }) =>
    new StepResponse(
      await needsOfPublished(
        container,
        records.map(({ product_id }) => product_id),
      ),
    ),
);

const refuseLostStep = createStep(
  "refuse-lost-facts",
  async (before: Awaited<ReturnType<typeof needsOfPublished>>, { container }) => {
    await refuseLost(container, before);

    return new StepResponse(undefined);
  },
);

/** Saves what the shop knows about Products, and Medusa has no field for. */
export const saveProductInformationWorkflow = createWorkflow(
  "save-product-information",
  (records: WorkflowData<ReadonlyArray<InformationEdit>>) => {
    const before = readNeedsStep(records);
    saveInformationStep(records);
    refuseLostStep(before);
    emitEventStep({
      eventName: INFORMATION_SAVED,
      data: transform(records, (saved) => saved.map(({ product_id: id }) => ({ id }))),
    });
  },
);

const bringBrandsStep = createStep(
  "bring-supplier-brands",
  async (brands: ReadonlyArray<StoredBrand>, { container }) => {
    const renamed = await container
      .resolve<InformationModuleService>(INFORMATION_MODULE)
      .bringBrands(brands);

    return new StepResponse(renamed.map((id) => ({ id })));
  },
);

/** Brings the list of Supplier Brands from Odoo. */
export const bringSupplierBrandsWorkflow = createWorkflow(
  "bring-supplier-brands",
  (brands: WorkflowData<ReadonlyArray<StoredBrand>>) => {
    const renamed = bringBrandsStep(brands);
    emitEventStep({ eventName: SUPPLIER_BRAND_RENAMED, data: renamed });
  },
);

const saveMakerStep = createStep(
  "save-supplier-brand-maker",
  async ({ id, ...maker }: { readonly id: string } & Partial<BrandMaker>, { container }) => {
    const information = container.resolve<InformationModuleService>(INFORMATION_MODULE);
    const before = await information.retrieveSupplierBrand(id);
    await information.updateSupplierBrands({ id, ...maker });

    return new StepResponse(undefined, before);
  },
  async (before, { container }) => {
    if (before) {
      const { products: _products, ...brand } = before;
      await container
        .resolve<InformationModuleService>(INFORMATION_MODULE)
        .updateSupplierBrands(brand);
    }
  },
);

/** Saves who answers for the Products of a Supplier Brand. */
export const saveMakerWorkflow = createWorkflow(
  "save-supplier-brand-maker",
  (brand: WorkflowData<{ readonly id: string } & Partial<BrandMaker>>) => {
    saveMakerStep(brand);
  },
);
