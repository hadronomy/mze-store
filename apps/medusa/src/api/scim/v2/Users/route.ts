import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { answer, answerList, pageOf, Person, userResource } from "~/access/scim";
import { ACCESS_MODULE } from "~/modules/access";
import { keepPersonWorkflow } from "~/workflows/follow-pocket-id";

export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const page = pageOf(req);
  const [people, total] = await req.scope
    .resolve(ACCESS_MODULE)
    .listAndCountAccessOperators({}, { ...page, order: { id: "ASC" } });
  answerList(res, page, people.map(userResource), total);
}

export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { result } = await keepPersonWorkflow(req.scope).run({
    input: { resource: Person.parse(req.body) },
  });
  answer(res, 201, userResource(result));
}
