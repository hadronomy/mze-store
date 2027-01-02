import { toast } from "@medusajs/ui";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ChangeLabel, Pack, ParcelIds, SaidLabel } from "../../parcels/schema";
import type { CarriersResponse, OrderParcelsResponse, ParcelsResponse } from "../../parcels/types";
import { sdk } from "./client";

const KEY = "parcels";

/** A paid Order comes by itself, and another Operator can pack one. */
const EVERY_MS = 20_000;

export const board = queryOptions({
  queryKey: [KEY, "board"],
  queryFn: ({ signal }) => sdk.client.fetch<ParcelsResponse>("/admin/parcels", { signal }),
  refetchInterval: EVERY_MS,
});

export const parcelsOf = (orderId: string) =>
  queryOptions({
    queryKey: [KEY, "order", orderId],
    queryFn: ({ signal }) =>
      sdk.client.fetch<OrderParcelsResponse>(`/admin/orders/${orderId}/parcels`, { signal }),
    refetchInterval: EVERY_MS,
  });

/** What the shop knows about its Carriers. It helps to read a number that does not say who wrote it. */
export const carriers = queryOptions({
  queryKey: [KEY, "carriers"],
  queryFn: ({ signal }) => sdk.client.fetch<CarriersResponse>("/admin/carriers", { signal }),
});

type Change =
  | {
      readonly does: "pack";
      /** The first one gives the address. */
      readonly orderIds: ReadonlyArray<string>;
      readonly label: SaidLabel | null;
    }
  | { readonly does: "take" | "arrive"; readonly ids: ReadonlyArray<string> }
  | { readonly does: "label"; readonly id: string; readonly label: SaidLabel }
  | { readonly does: "unpack"; readonly id: string };

const post = (path: string, body: Pack | ParcelIds | ChangeLabel) =>
  sdk.client.fetch(path, { method: "POST", body });

const send = (change: Change) => {
  switch (change.does) {
    case "pack":
      return post("/admin/parcels", {
        order_ids: [...change.orderIds],
        label: change.label,
      } satisfies Pack);
    case "take":
      return post("/admin/parcels/taken", { ids: [...change.ids] } satisfies ParcelIds);
    case "arrive":
      return post("/admin/parcels/arrived", { ids: [...change.ids] } satisfies ParcelIds);
    case "label":
      return post(`/admin/parcels/${change.id}`, { label: change.label } satisfies ChangeLabel);
    case "unpack":
      return sdk.client.fetch(`/admin/parcels/${change.id}`, { method: "DELETE" });
  }
};

/** Everything that an Operator does to a Parcel. Each page that shows one reads it again. */
export function useParcelChange() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: send,
    onError: ({ message }) => toast.error(message),
    // Also after a refusal, because it can mean that somebody else was faster.
    onSettled: () =>
      Promise.all(
        // The last two belong to the Order page of Medusa, and to the card of its emails.
        [[KEY], ["orders"], ["order-emails"]].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
