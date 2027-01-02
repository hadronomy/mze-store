import { toast } from "@medusajs/ui";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { AccountResponse } from "../../api/admin/customers/[id]/account/types";
import type { MoveAccount } from "../../api/admin/customers/[id]/account/schema";
import { sdk } from "./client";

const pathOf = (customerId: string) => `/admin/customers/${customerId}/account`;

export const accountOf = (customerId: string) =>
  queryOptions({
    queryKey: ["customer-account", customerId],
    queryFn: ({ signal }) => sdk.client.fetch<AccountResponse>(pathOf(customerId), { signal }),
    // The person can be at the counter with the phone in hand, and change something too.
    refetchInterval: 15_000,
  });

/** One thing that an Operator does for the person, and the words after it. */
export interface Help {
  readonly path: `devices${string}` | `ways/${string}` | "move";
  readonly done: string;
  /** Only to start a move. Everything else takes something away. */
  readonly move?: MoveAccount;
}

export function useHelp(customerId: string) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ path, move }: Help) =>
      sdk.client.fetch<AccountResponse>(
        `${pathOf(customerId)}/${path}`,
        move ? { method: "POST", body: move } : { method: "DELETE" },
      ),
    onSuccess: (response, { done }) => {
      client.setQueryData(accountOf(customerId).queryKey, response);
      toast.success(done);
    },
    onError: ({ message }) => toast.error(message),
  });
}
