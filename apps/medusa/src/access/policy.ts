import type { MedusaContainer } from "@medusajs/framework/types";
import { z } from "@medusajs/framework/zod";
import { Policy } from "@mze-store/access";
import { ACCESS_MODULE } from "~/modules/access";
import { Shop } from "./shop";
import type { AbilityId } from "./shop";
import { OWNERS, START } from "./start";

export const RULES = { owners: OWNERS };

const StoredGroups = z.record(z.string(), z.array(z.string()));

export interface CurrentPolicy {
  /** 0 until the first save. */
  readonly version: number;
  readonly groups: Policy.Policy<AbilityId>;
}

const settle = (groups: Policy.Policy<string>) =>
  // An Ability that the code does not know any more falls away here.
  Policy.settle(Shop, RULES, groups);

/** The Access Policy that is true now. */
export async function readPolicy(container: MedusaContainer): Promise<CurrentPolicy> {
  const latest = await container.resolve(ACCESS_MODULE).latestPolicy();

  return {
    version: latest?.version ?? 0,
    groups: settle(latest ? StoredGroups.parse(latest.groups) : START),
  };
}

/** What was true before the last save. */
export async function versionBefore(
  container: MedusaContainer,
  { version }: CurrentPolicy,
): Promise<Policy.Policy<AbilityId>> {
  const [before] = await container
    .resolve(ACCESS_MODULE)
    .listAccessPolicies({ version: version - 1 });
  return settle(before ? StoredGroups.parse(before.groups) : START);
}

/** What was true on a day, or nothing when the shop did not exist yet. */
export async function policyOn(
  container: MedusaContainer,
  day: Date,
): Promise<Policy.Policy<AbilityId> | undefined> {
  const access = container.resolve(ACCESS_MODULE);
  const [[policy], [use]] = await Promise.all([
    access.listAccessPolicies(
      { created_at: { $lte: day } },
      { order: { version: "DESC" }, take: 1 },
    ),
    access.listAccessUses({ created_at: { $lte: day } }, { take: 1 }),
  ]);
  if (policy) {
    return settle(StoredGroups.parse(policy.groups));
  }
  return use && settle(START);
}
