import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Known } from "../../parcels/known";
import type { CarrierId } from "../../parcels/known";
import type { SaidLabel } from "../../parcels/schema";
import { carriers } from "./parcels";

/**
 * What an Operator typed or scanned, and the Carrier that they chose when the number does not say it.
 * `goesTo` is the postal code of the address, to find the sticker of another box. There is none while
 * an Operator has to choose the address.
 */
export function useLabelDraft(goesTo: string | undefined) {
  const { data } = useQuery(carriers);
  const [{ text, choice }, setDraft] = useState<{ text: string; choice?: CarrierId }>({ text: "" });
  const reading = Known.recognise(text, data?.used);
  const found =
    reading.found.find(({ carrier }) => carrier === choice) ??
    (reading._tag === "Sure" ? reading.found[0] : undefined);

  return {
    text,
    reading,
    /** The Carrier and the number that the draft means. Nothing while that is open. */
    found,
    label: found && ({ carrier: found.carrier, number: found.number } satisfies SaidLabel),
    isChosen: found !== undefined && found.carrier === choice,
    goesTo,
    /** The sticker is for a box that goes to another place. */
    isElsewhere: found?.to !== undefined && goesTo !== undefined && found.to !== goesTo,
    write: (next: string) => setDraft({ text: next }),
    choose: (carrier: CarrierId) => setDraft({ text, choice: carrier }),
  };
}

export type LabelDraft = ReturnType<typeof useLabelDraft>;
