import type { AuthContext } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { Decision } from "@mze-store/access";
import { ACCESS_MODULE } from "~/modules/access";
import { Shop } from "./shop";
import type { AbilityId } from "./shop";
import { OWNERS } from "./start";

/** Who sends a request to the admin API. */
export interface Who {
  readonly kind: "operator" | "program";
  readonly id: string;
  readonly name: string;
  /** In the group that can do everything, also what no Ability opens. */
  readonly isOwner: boolean;
  readonly holder: Decision.Holder<AbilityId>;
}

/**
 * Finds who asks, and what they have at this moment. It reads the database each
 * time: Medusa trusts a session until it ends, and a person who left the shop must
 * lose their access now. Nobody means: no access.
 */
export const readWho = (
  container: MedusaContainer,
  { actor_id: id, actor_type: type }: Pick<AuthContext, "actor_id" | "actor_type">,
  provedAt: number,
): Promise<Who | undefined> =>
  type === "api-key" ? readProgram(container, id) : readOperator(container, id, provedAt);

async function readProgram(container: MedusaContainer, id: string): Promise<Who | undefined> {
  const [[program], key] = await Promise.all([
    container.resolve(ACCESS_MODULE).listAccessPrograms({ api_key_id: id }),
    container.resolve(Modules.API_KEY).retrieveApiKey(id),
  ]);
  const isOver = program === undefined || program.until.getTime() <= Date.now();

  return {
    kind: "program",
    id,
    name: key.title,
    isOwner: false,
    holder: {
      groups: [],
      own: isOver ? [] : Shop.role(program.abilities),
      loans: [],
      // The Operator who gave the Abilities used their passkey. A key has none.
      provedAt: Number.POSITIVE_INFINITY,
    },
  };
}

async function readOperator(
  container: MedusaContainer,
  id: string,
  provedAt: number,
): Promise<Who | undefined> {
  const access = container.resolve(ACCESS_MODULE);
  const [{ data: users }, [person], loans] = await Promise.all([
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "user",
      fields: ["email", "first_name", "last_name"],
      filters: { id },
    }),
    access.listAccessOperators({ user_id: id }),
    access.listAccessLoans({ user_id: id, until: { $gt: new Date() } }),
  ]);
  const [user] = users;
  if (user === undefined || person?.is_active === false) {
    return undefined;
  }

  const groups = person
    ? (await access.listAccessGroups({}, { select: ["name", "members"] })).flatMap(
        ({ name, members }) => (members.includes(person.id) ? [name] : []),
      )
    : // Made with `bun run operator:create`, and not by Pocket ID.
      [OWNERS];

  return {
    kind: "operator",
    id,
    name: [user.first_name, user.last_name].filter(Boolean).join(" ") || user.email,
    isOwner: groups.includes(OWNERS),
    holder: {
      groups,
      own: [],
      loans: loans.flatMap(({ ability, until }) =>
        Shop.role([ability]).map((one) => ({ ability: one, until: until.getTime() })),
      ),
      // Without Pocket ID there is no passkey to ask for.
      provedAt: person ? provedAt : Number.POSITIVE_INFINITY,
    },
  };
}
