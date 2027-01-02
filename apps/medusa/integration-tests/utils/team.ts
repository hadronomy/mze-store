import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ACCESS_MODULE } from "~/modules/access";
import { signInAsOperator } from "./operator";

interface Member {
  readonly headers: Record<string, string>;
  readonly id: string;
  readonly userId: string;
  /** Their name in Pocket ID. */
  readonly subject: string;
}

/** An Operator who came from Pocket ID, in one group. They sign in with a password, because a test has no browser. */
export async function signInFrom(
  container: MedusaContainer,
  api: Parameters<typeof signInAsOperator>[1],
  group: string,
): Promise<Member> {
  const subject = randomUUID();
  const email = `${randomUUID()}@example.com`;
  const access = container.resolve(ACCESS_MODULE);
  const { headers } = await signInAsOperator(container, api, { email, password: "supersecret" });
  const [user] = await container.resolve("user").listUsers({ email });
  const { id } = await access.createAccessOperators({
    user_id: user?.id,
    pocket_id: subject,
    profile: {},
    is_active: true,
  });
  await container.resolve("auth").createAuthIdentities({
    provider_identities: [{ provider: "pocket-id", entity_id: subject }],
    app_metadata: { user_id: user?.id },
  });
  const [known] = await access.listAccessGroups({ name: group });
  await (known
    ? access.updateAccessGroups({ id: known.id, members: [...known.members, id] })
    : access.createAccessGroups({ name: group, pocket_id: randomUUID(), members: [id] }));

  return { headers, id, userId: user?.id ?? "", subject };
}
