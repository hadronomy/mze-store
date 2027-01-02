import { toast } from "@medusajs/ui";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ChangeLabel, NewLabel, Pack, ParcelIds, SaidLabel } from "../../parcels/schema";
import type {
  CarriersResponse,
  OrderParcelsResponse,
  PackedResponse,
  ParcelsResponse,
  UnpackedResponse,
} from "../../parcels/types";
import { sdk } from "./client";
import { printLabel } from "./print";
import type { Printable } from "./print";

const KEY = "parcels";
const CHANGE = [KEY, "change"];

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

type GivenLabel = SaidLabel | NewLabel;

type Change =
  | {
      readonly does: "pack";
      /** The first one gives the address. */
      readonly orderIds: ReadonlyArray<string>;
      readonly label: GivenLabel | null;
    }
  | { readonly does: "take" | "arrive"; readonly ids: ReadonlyArray<string> }
  | { readonly does: "label"; readonly id: string; readonly label: GivenLabel }
  | { readonly does: "unpack"; readonly id: string };

const post = <Answer>(path: string, body: Pack | ParcelIds | ChangeLabel) =>
  sdk.client.fetch<Answer>(path, { method: "POST", body });

/** What a Carrier said about a label, in the answers that have one. */
type Done = Partial<Pick<PackedResponse, "parcel_id" | "no" | "kept">>;

const send = (change: Change): Promise<Done> => {
  switch (change.does) {
    case "pack":
      return post<PackedResponse>("/admin/parcels", {
        order_ids: [...change.orderIds],
        label: change.label,
      } satisfies Pack);
    case "take":
      return post<Done>("/admin/parcels/taken", { ids: [...change.ids] } satisfies ParcelIds);
    case "arrive":
      return post<Done>("/admin/parcels/arrived", { ids: [...change.ids] } satisfies ParcelIds);
    case "label":
      return post<PackedResponse>(`/admin/parcels/${change.id}`, {
        label: change.label,
      } satisfies ChangeLabel);
    case "unpack":
      return sdk.client.fetch<UnpackedResponse>(`/admin/parcels/${change.id}`, {
        method: "DELETE",
      });
  }
};

/** A label that exists now has to come out of the printer. */
const printableIn = ({ parcel_id: parcelId, no }: Done, change: Change): Printable | undefined => {
  const label = change.does === "pack" || change.does === "label" ? change.label : null;

  return parcelId && !no && label && "boxes" in label
    ? { parcelId, carrier: label.carrier, boxes: label.boxes.length }
    : undefined;
};

/** Everything that an Operator does to a Parcel. Each page that shows one reads it again. */
export function useParcelChange() {
  const client = useQueryClient();

  const mutation = useMutation({
    mutationKey: CHANGE,
    mutationFn: send,
    onSuccess: async (done, change) => {
      if (done.kept) {
        toast.warning("The Carrier still has the old label", {
          description: "Cancel it on the page of the Carrier, and tear it up.",
        });
      }
      const printable = printableIn(done, change);
      // The next Order opens after this, so a second Enter never packs it by mistake.
      await (printable && printLabel(printable));
    },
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
  const mutate: typeof mutation.mutate = (change, options) => {
    // A second Enter comes before the button can show that it works already.
    if (change.does !== "pack" || client.isMutating({ mutationKey: CHANGE }) === 0) {
      mutation.mutate(change, options);
    }
  };

  return { ...mutation, mutate };
}
