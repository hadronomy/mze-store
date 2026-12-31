import { completeCartWorkflow } from "@medusajs/medusa/core-flows";
import { refuseUnready } from "~/checkout/readiness";

// The Shopper can change the address after the payment started. A refusal here
// gives the money back.
completeCartWorkflow.hooks.validate(({ input }, { container }) =>
  refuseUnready(container, input.id),
);
