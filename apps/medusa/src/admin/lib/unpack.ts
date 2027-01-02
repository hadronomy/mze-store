import { usePrompt } from "@medusajs/ui";
import { canCancel, titleOf } from "../../parcels/known";
import type { ParcelToSend } from "../../parcels/types";
import { useParcelChange } from "./parcels";

/**
 * Takes a Parcel apart. The shop forgets its number, so a label that the Carrier cannot cancel has to
 * go first.
 */
export function useUnpack() {
  const ask = usePrompt();
  const change = useParcelChange();

  return {
    isPending: change.isPending,
    unpack: async ({ id, label }: ParcelToSend): Promise<void> => {
      const isSure =
        !label?.made ||
        !label.carrier ||
        canCancel(label.carrier) ||
        (await ask({
          title: "Tear up the label",
          description: `${titleOf(label.carrier)} cannot cancel a label. Tear it up before you unpack, so that nobody puts it on another box.`,
          confirmText: "It is gone, unpack",
          cancelText: "Keep the Parcel",
          variant: "confirmation",
        }));
      if (isSure) {
        change.mutate({ does: "unpack", id });
      }
    },
  };
}
