import type { MedusaContainer } from "@medusajs/framework/types";
import type { Trace } from "./trace";

/** One thing about a person, in Spanish. Without a value, nobody reads the line. */
export type Line = readonly [name: string, value: string | null | undefined];

const DAY = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeZone: "Atlantic/Canary" });

/** “2 de enero de 2027”, in the clock of the shop. */
export const dayOf = (moment: Date): string => DAY.format(moment);

interface Does<Found> {
  /**
   * What the person has here. It fills the card in the admin and the Sealed Copy. After `empty` it
   * finds nothing.
   */
  readonly find: (container: MedusaContainer, trace: Trace) => Promise<ReadonlyArray<Found>>;
  /** The same for the person, who has a right to read it. */
  readonly tell: (found: Found) => ReadonlyArray<Line>;
  /** Forgets the person. A second time does no harm, so a try that stopped halfway can start again. */
  readonly empty: (container: MedusaContainer, trace: Trace) => Promise<void>;
}

/** One place that knows people. */
export interface Place<Name extends string, Found> extends Pick<Does<Found>, "find" | "empty"> {
  readonly name: Name;
  /** What `find` finds, as `tell` says it. */
  readonly read: (
    container: MedusaContainer,
    trace: Trace,
  ) => Promise<ReadonlyArray<ReadonlyArray<Line>>>;
}

/** Gives the compiler the name of a place and the type of what it finds. */
export const place = <const Name extends string, Found>(
  name: Name,
  { find, tell, empty }: Does<Found>,
): Place<Name, Found> => ({
  name,
  find,
  empty,
  read: async (container, trace) => (await find(container, trace)).map((found) => tell(found)),
});
