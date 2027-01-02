import type { MedusaContainer } from "@medusajs/framework/types";
import { databaseOf } from "./database";

/**
 * Takes a request out of `waiting`, and says whether this call was the one that did it.
 *
 * The person can press Stop in the second that the work starts. One of the two wins, and the
 * other one hears it.
 */
export const takeRequest = async (
  container: MedusaContainer,
  id: string,
  change: { readonly state: "working" } | { readonly state: "stopped"; readonly ended_at: Date },
): Promise<boolean> => {
  const taken = await databaseOf(container)("erasure_request")
    .where({ id, state: "waiting" })
    .update({ ...change, updated_at: new Date() });

  return taken === 1;
};
