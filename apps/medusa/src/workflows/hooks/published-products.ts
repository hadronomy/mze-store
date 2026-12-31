import { createProductsWorkflow, updateProductsWorkflow } from "@medusajs/medusa/core-flows";
import { refuseIncomplete } from "~/catalog/publishing";

// Every way to publish ends in one of these two workflows: the button in the
// admin, the bulk editor, and a CSV file. A refusal rolls the workflow back.
createProductsWorkflow.hooks.productsCreated(refuseIncomplete);
updateProductsWorkflow.hooks.productsUpdated(refuseIncomplete);
