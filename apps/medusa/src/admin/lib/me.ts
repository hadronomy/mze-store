import { queryOptions, useQuery } from "@tanstack/react-query";
import type { AbilityId } from "../../access/shop";
import type { MyAccessResponse } from "../../access/types";
import { sdk } from "./client";

export const myAccess = queryOptions({
  queryKey: ["access", "me"],
  queryFn: ({ signal }) => sdk.client.fetch<MyAccessResponse>("/admin/access/me", { signal }),
});

/** Whether this person has an Ability. True until the answer comes: the server refuses anyway. */
export function useCan(ability: AbilityId): boolean {
  const { data } = useQuery(myAccess);
  return data?.abilities.includes(ability) ?? true;
}
