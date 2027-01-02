import type { ParcelToSend } from "../../parcels/types";
import { titleOf } from "../../parcels/known";
import { formatSpan, formatWhen } from "./days";

/** One thing that happened to a Parcel, in the words of the shop. */
export interface Step {
  readonly at: number;
  readonly title: string;
}

/** What to say about a Parcel now. */
export interface Story {
  readonly title: string;
  readonly note: string;
  /** The oldest first. There is always one, because a Parcel starts when somebody packs it. */
  readonly steps: readonly [Step, ...ReadonlyArray<Step>];
  /** Since when the Carrier has it. The line is dotted before, because the box only waits. */
  readonly takenAt: number | undefined;
  readonly isDelivered: boolean;
}

export function storyOf(parcel: ParcelToSend, now: number): Story {
  const { packed_at: packed, taken_at: taken, delivered_at: delivered, receiver, label } = parcel;
  const who = label?.carrier ? titleOf(label.carrier) : "the Carrier";
  const Who = label?.carrier ? who : "The Carrier";
  const place = receiver.city ? ` to ${receiver.city}` : "";
  const story = (title: string, note: string): Story => ({
    title,
    note,
    steps: [
      { at: Date.parse(packed), title: "Packed" },
      ...(taken ? [{ at: Date.parse(taken), title: `${Who} took it` }] : []),
      ...(delivered ? [{ at: Date.parse(delivered), title: "Delivered" }] : []),
    ],
    takenAt: taken ? Date.parse(taken) : undefined,
    isDelivered: delivered !== null,
  });

  if (delivered) {
    return story(
      "Delivered",
      taken
        ? `${formatSpan(Date.parse(delivered) - Date.parse(taken))} after ${who} took it.`
        : `The shop wrote it down ${formatWhen(delivered, now)}.`,
    );
  }

  return taken
    ? story(`On its way${place}`, `${Who} took it ${formatWhen(taken, now)}.`)
    : story("Packed", `Waiting for ${who} since ${formatWhen(packed, now).replace(/^on /u, "")}.`);
}
