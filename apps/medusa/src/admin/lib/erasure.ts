import { toast } from "@medusajs/ui";
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ErasuresResponse, PersonalDataResponse } from "../../erasure/types";
import type { AskErasure } from "../../api/admin/customers/[id]/erasure/schema";
import { sdk } from "./client";

export const PAGE_SIZE = 20;

const pathOf = (customerId: string) => `/admin/customers/${customerId}/erasure`;

export const personalDataOf = (customerId: string) =>
  queryOptions({
    queryKey: ["personal-data", customerId],
    queryFn: ({ signal }) => sdk.client.fetch<PersonalDataResponse>(pathOf(customerId), { signal }),
  });

export const erasures = (offset: number) =>
  queryOptions({
    queryKey: ["erasures", offset],
    queryFn: ({ signal }) =>
      sdk.client.fetch<ErasuresResponse>("/admin/erasures", {
        signal,
        query: { offset, limit: PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });

type Change = ({ readonly does: "ask" } & AskErasure) | { readonly does: "stop" };

/** Asks for a person, or stops it. */
export function useErasure(customerId: string) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (change: Change) =>
      sdk.client.fetch<PersonalDataResponse>(
        pathOf(customerId),
        change.does === "ask"
          ? { method: "POST", body: { email: change.email } satisfies AskErasure }
          : { method: "DELETE" },
      ),
    onSuccess: async (data, { does }) => {
      client.setQueryData(personalDataOf(customerId).queryKey, data);
      toast.success(does === "ask" ? "The three days start now." : "The person stays.");
      await client.invalidateQueries({ queryKey: ["erasures"] });
    },
    // The dialog stays open and says it there.
    onError: ({ message }, { does }) => does === "stop" && toast.error(message),
  });
}

const FILE_NAME = /filename="([^"]+)"/u;

/** Saves a file that only comes after a new passkey proof, so a plain link cannot get it. */
export function useDownload(path: string) {
  return useMutation({
    mutationFn: async () => {
      const response = await sdk.client.fetch<Response>(path, {
        method: "POST",
        headers: { accept: "*/*" },
      });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download =
        FILE_NAME.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "download";
      link.click();
      URL.revokeObjectURL(link.href);
    },
    onError: ({ message }) => toast.error(message),
  });
}
