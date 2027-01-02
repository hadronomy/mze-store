import type { MedusaContainer } from "@medusajs/framework/types";
import { z } from "@medusajs/framework/zod";
import { Policy } from "@mze-store/access";
import { ACCESS_MODULE } from "~/modules/access";
import { Shop } from "./shop";
import type { AbilityId } from "./shop";
import { OWNERS, START } from "./start";

const RULES = { owners: OWNERS };

const StoredGroups = z.record(z.string(), z.array(z.string()));

export interface CurrentPolicy {
  /** 0 until the first save. */
  readonly version: number;
  readonly groups: Policy.Policy<AbilityId>;
}

/** The Access Policy that is true now. */
export async function readPolicy(container: MedusaContainer): Promise<CurrentPolicy> {
  const latest = await container.resolve(ACCESS_MODULE).latestPolicy();

  return {
    version: latest?.version ?? 0,
    // An Ability that the code does not know any more falls away here.
    groups: Policy.settle(Shop, RULES, latest ? StoredGroups.parse(latest.groups) : START),
  };
}
