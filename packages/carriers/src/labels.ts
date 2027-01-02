import { Schema } from "effect";
import type { Array } from "effect";

/** What is in the printer. A roll gives one label at a time, and a sheet can take more than one. */
export const Paper = Schema.Literals(["label", "a4", "a4-of-2", "a4-of-3"]);
export type Paper = typeof Paper.Type;

/** How many labels a sheet has room for. Correos does not say it of its `a4`, so that one is always new. */
export const places = {
  label: 1,
  a4: 1,
  "a4-of-2": 2,
  "a4-of-3": 3,
} as const satisfies Record<Paper, number>;

/** What a company can do with a label, as data, so that a page can read it too. */
export interface Labels<
  out Papers extends Array.NonEmptyReadonlyArray<Paper> = Array.NonEmptyReadonlyArray<Paper>,
  out Cancels extends boolean = boolean,
> {
  /** The usual one comes first. */
  readonly papers: Papers;
  /** The company can forget a label that it made. */
  readonly cancels: Cancels;
}

/**
 * Says what a company can do. The code that talks to it has to do exactly that.
 *
 * @example
 * ```ts
 * Labels.make({ papers: ["label", "a4"], cancels: true });
 * ```
 */
export const make = <
  const Papers extends Array.NonEmptyReadonlyArray<Paper>,
  const Cancels extends boolean,
>(
  labels: Labels<Papers, Cancels>,
): Labels<Papers, Cancels> => labels;

/** Nobody wrote the code for it, so a person makes the label on the page of the company. */
export const byHand = undefined;

/** Where a label goes: the paper, and the first place that is free on it, from 0. */
export interface Sheet<out Of extends Paper = Paper> {
  readonly paper: Of;
  readonly place: number;
}

const isRoll = (paper: Paper): boolean => paper === "label";

/**
 * What a company has to print for the paper that is in the printer. When it has no such paper it uses
 * another one of the same size, and that one starts at its first place.
 */
export const fit = <const Papers extends Array.NonEmptyReadonlyArray<Paper>>(
  { papers }: Labels<Papers>,
  { paper: wanted, place }: Sheet,
): Sheet<Papers[number]> => {
  const has: ReadonlyArray<Papers[number]> = papers;
  const same = has.find((paper) => paper === wanted);

  return same === undefined
    ? { paper: has.find((paper) => isRoll(paper) === isRoll(wanted)) ?? papers[0], place: 0 }
    : { paper: same, place: Math.min(place, places[same] - 1) };
};
