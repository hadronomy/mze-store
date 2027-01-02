import { Labels } from "@mze-store/carriers";
import { Option, Schema } from "effect";
import { useSyncExternalStore } from "react";
import type { Sheet } from "../../parcels/schema";

const KEY = "mze:paper";
const Stored = Schema.fromJsonString(
  Schema.Struct({
    paper: Labels.Paper,
    place: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2 })),
  }),
);
const listeners = new Set<() => void>();

let sheet: Sheet = Option.getOrElse(
  Schema.decodeUnknownOption(Stored)(localStorage.getItem(KEY)),
  (): Sheet => ({ paper: "label", place: 0 }),
);

/** What is in the printer beside this computer. Another computer has another printer. */
export const sheetNow = (): Sheet => sheet;

export function putSheet(next: Sheet): void {
  sheet = next;
  localStorage.setItem(KEY, Schema.encodeSync(Stored)(next));
  for (const listener of listeners) {
    listener();
  }
}

/** The next free place, after this many labels came out on the same sheet. */
export const placeAfter = ({ paper, place }: Sheet, labels: number): Sheet => ({
  paper,
  place: (place + labels) % Labels.places[paper],
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => void listeners.delete(listener);
};

export const useSheet = (): Sheet => useSyncExternalStore(subscribe, sheetNow);
