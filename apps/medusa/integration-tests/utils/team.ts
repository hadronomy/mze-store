import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ACCESS_MODULE } from "~/modules/access";
import { signInAsOperator } from "./operator";

/** An Operator who came from Pocket ID, in one group. They sign in with a password, because a test has no browser. */
export async function signInFrom(
  container: MedusaContainer,
  api: Parameters<typeof signInAsOperator>[1],
  group: string,
): Promise<{ headers: Record<string, string>; id: string; userId: string }> {
  const email = `${randomUUID()}@example.com`;
  const access = container.resolve(ACCESS_MODULE);
  const { headers } = await signInAsOperator(container, api, { email, password: "supersecret" });
  const [user] = await container.resolve("user").listUsers({ email });
  const { id } = await access.createAccessOperators({
    user_id: user?.id,
    pocket_id: randomUUID(),
    profile: {},
    is_active: true,
  });
  const [known] = await access.listAccessGroups({ name: group });
  await (known
    ? access.updateAccessGroups({ id: known.id, members: [...known.members, id] })
    : access.createAccessGroups({ name: group, pocket_id: randomUUID(), members: [id] }));

  return { headers, id, userId: user?.id ?? "" };
}
