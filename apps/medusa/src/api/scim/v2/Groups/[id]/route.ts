import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { answer, Group, groupResource } from "~/access/scim";
import { keepGroupWorkflow, removeGroupWorkflow } from "~/workflows/follow-pocket-id";

export async function PUT(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { result } = await keepGroupWorkflow(req.scope).run({
    input: { id: req.params["id"] ?? "", resource: Group.parse(req.body) },
  });
  answer(res, 200, groupResource(result));
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await removeGroupWorkflow(req.scope).run({ input: req.params["id"] ?? "" });
  res.sendStatus(204);
}
