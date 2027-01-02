import type { SaidLabel } from "../../parcels/schema";
import { Known } from "../../parcels/known";
import type { CarrierId } from "../../parcels/known";

/** What an Operator typed, and the Carrier that they chose when the number fits more than one. */
export interface Draft {
  readonly text: string;
  readonly choice?: CarrierId | undefined;
  /** The choice comes from an earlier number, and nobody said it for this one. */
  readonly isGuess?: boolean;
}

export const EMPTY: Draft = { text: "" };

/** Carriers count in the same way, but each one always with as many digits. */
const keyOf = (number: string) => `mze-carrier-of-${number.length}`;

/**
 * Reads what the field has now. A number that fits more than one Carrier gets the one that an
 * Operator chose last for a number of this length, so the next scan needs no hand on the mouse.
 */
export function draftOf(text: string): Draft {
  const [first, second] = Known.recognise(text);
  if (!first || !second) {
    return { text };
  }
  const last = localStorage.getItem(keyOf(first.number));
  const choice = Known.recognise(text).find(({ carrier }) => carrier === last)?.carrier;

  return { text, choice, isGuess: choice !== undefined };
}

/** An Operator says who it is, for this number and the next ones like it. */
export function choose(draft: Draft, { carrier, number }: SaidLabel): Draft {
  localStorage.setItem(keyOf(number), carrier);

  return { text: draft.text, choice: carrier };
}

/** The label that a draft means. Nothing when no Carrier, or more than one, can have written it. */
export const labelOf = ({ text, choice }: Draft): SaidLabel | undefined => {
  const found = Known.recognise(text);

  return found.length === 1 ? found[0] : found.find(({ carrier }) => carrier === choice);
};
