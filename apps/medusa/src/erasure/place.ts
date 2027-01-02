import type { MedusaContainer } from "@medusajs/framework/types";
import type { Trace } from "./trace";

/** One place that knows people. */
export interface Place<Name extends string, Found> {
  readonly name: Name;
  /**
   * What the person has here, in words that the person can read. It fills the card in the admin,
   * the copy that a person can ask for, and the Sealed Copy. After `empty` it finds nothing.
   */
  readonly find: (container: MedusaContainer, trace: Trace) => Promise<ReadonlyArray<Found>>;
  /** Forgets the person. A second time does no harm, so a try that stopped halfway can start again. */
  readonly empty: (container: MedusaContainer, trace: Trace) => Promise<void>;
}

/** Gives the compiler the name of a place and the type of what it finds. */
export const place = <const Name extends string, Found>(
  name: Name,
  does: Omit<Place<Name, Found>, "name">,
): Place<Name, Found> => ({ name, ...does });
