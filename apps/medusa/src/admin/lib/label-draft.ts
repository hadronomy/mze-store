import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Known } from "../../parcels/known";
import type { CarrierId } from "../../parcels/known";
import type { SaidLabel } from "../../parcels/schema";
import type { OrderToPack } from "../../parcels/types";
import { carriers } from "./parcels";
import { whoOf } from "./who";

/** Where the Parcel goes, and who the shop proposes for that place. */
type Goal = Pick<OrderToPack, "receiver" | "proposal">;

/**
 * What an Operator typed or scanned, and the Carrier that they chose when the number does not say it.
 * There is no goal while an Operator has to choose the address.
 */
export function useLabelDraft(goal: Goal | undefined) {
  const { data } = useQuery(carriers);
  const [{ text, choice }, setDraft] = useState<{ text: string; choice?: CarrierId }>({ text: "" });
  const reading = Known.recognise(text, data?.used);
  const goesTo = goal?.receiver.postal_code;
  const proposal = goal?.proposal ?? undefined;
  const { found, because } = whoOf(reading, choice, proposal?.carrier);

  return {
    text,
    reading,
    proposal,
    /** The Carrier and the number that the draft means. Nothing while that is open. */
    found,
    because,
    label: found && ({ carrier: found.carrier, number: found.number } satisfies SaidLabel),
    /** The postal code of the address, to find the sticker of another box. */
    goesTo,
    /** The sticker is for a box that goes to another place. */
    isElsewhere: found?.to !== undefined && goesTo !== undefined && found.to !== goesTo,
    write: (next: string) => setDraft({ text: next }),
    choose: (carrier: CarrierId) => setDraft({ text, choice: carrier }),
  };
}

export type LabelDraft = ReturnType<typeof useLabelDraft>;
