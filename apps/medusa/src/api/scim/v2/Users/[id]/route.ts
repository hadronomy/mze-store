import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { answer, Person, userResource } from "~/access/scim";
import { keepPersonWorkflow, removePersonWorkflow } from "~/workflows/follow-pocket-id";

// The rest of the API changes with POST. SCIM decides its own methods.
export async function PUT(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { result } = await keepPersonWorkflow(req.scope).run({
    input: { id: req.params["id"] ?? "", resource: Person.parse(req.body) },
  });
  answer(res, 200, userResource(result));
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await removePersonWorkflow(req.scope).run({ input: req.params["id"] ?? "" });
  res.sendStatus(204);
}
