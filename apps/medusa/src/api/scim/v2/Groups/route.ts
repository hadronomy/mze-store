import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { answer, answerList, Group, groupResource, pageOf } from "~/access/scim";
import { ACCESS_MODULE } from "~/modules/access";
import { keepGroupWorkflow } from "~/workflows/follow-pocket-id";

export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const page = pageOf(req);
  const [groups, total] = await req.scope
    .resolve(ACCESS_MODULE)
    .listAndCountAccessGroups({}, { ...page, order: { id: "ASC" } });
  answerList(res, page, groups.map(groupResource), total);
}

export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { result } = await keepGroupWorkflow(req.scope).run({
    input: { resource: Group.parse(req.body) },
  });
  answer(res, 201, groupResource(result));
}
