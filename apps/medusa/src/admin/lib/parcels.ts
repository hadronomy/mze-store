import { toast } from "@medusajs/ui";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ChangeLabel, Pack, SaidLabel, Taken } from "../../parcels/schema";
import type {
  CarriersResponse,
  OrderParcelsResponse,
  ParcelsResponse,
  ParcelToSend,
} from "../../parcels/types";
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
  | { readonly does: "pack"; readonly orderId: string; readonly label: SaidLabel | null }
  | { readonly does: "take"; readonly ids: ReadonlyArray<string> }
  | { readonly does: "label"; readonly parcelId: string; readonly label: SaidLabel }
  | { readonly does: "unpack" | "deliver"; readonly parcel: ParcelToSend };

const post = (path: string, body?: Pack | Taken | ChangeLabel) =>
  sdk.client.fetch(path, { method: "POST", ...(body && { body }) });

const send = (change: Change) => {
  switch (change.does) {
    case "pack":
      return post("/admin/parcels", {
        order_id: change.orderId,
        label: change.label,
      } satisfies Pack);
    case "take":
      return post("/admin/parcels/taken", { ids: [...change.ids] } satisfies Taken);
    case "label":
      return post(`/admin/parcels/${change.parcelId}`, {
        label: change.label,
      } satisfies ChangeLabel);
    case "unpack":
      return sdk.admin.order.cancelFulfillment(change.parcel.order_id, change.parcel.id, {
        no_notification: true,
      });
    case "deliver":
      return post(`/admin/handovers/${change.parcel.id}`);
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
