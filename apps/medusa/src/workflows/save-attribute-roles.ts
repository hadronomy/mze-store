import { MedusaError } from "@medusajs/framework/utils";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { Roles } from "@mze-store/catalog";
import { Result } from "effect";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import type { RolesDecision } from "~/modules/catalog/service";

const saveRolesStep = createStep(
  "save-attribute-roles",
  async (decisions: ReadonlyArray<RolesDecision>, { container }) => {
    const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
    const products = new Map(
      (await catalog.listOdooProducts(decisions.map(({ key }) => key))).map((product) => [
        product.key,
        product,
      ]),
    );
    for (const { key, roles } of decisions) {
      const product = products.get(key);
      if (!product) {
        throw new MedusaError(MedusaError.Types.NOT_FOUND, "Odoo does not sell this Product.");
      }
      const arranged = Roles.arrange(product.facts, roles);
      if (Result.isFailure(arranged)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `${product.facts.name}: ${arranged.failure}`,
        );
      }
    }
    await catalog.decideRoles(decisions);

    return new StepResponse(
      undefined,
      [...products.values()].map(({ key, roles }) => ({ key, roles })),
    );
  },
  async (before, { container }) => {
    if (before) {
      await container.resolve<CatalogModuleService>(CATALOG_MODULE).decideRoles(before);
    }
  },
);

/** Saves what each attribute is. The next import divides the Products, or puts them together. */
export const saveAttributeRolesWorkflow = createWorkflow(
  "save-attribute-roles",
  (decisions: WorkflowData<ReadonlyArray<RolesDecision>>) =>
    new WorkflowResponse(saveRolesStep(decisions)),
);
