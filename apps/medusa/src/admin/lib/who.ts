import type { CarrierId, Known } from "../../parcels/known";

/**
 * Who brings it. The Operator wins, and then the number itself. Only a number that says nothing
 * follows the rule of the shop for that place, and without a rule what the shop does most.
 */
export function whoOf(
  reading: ReturnType<typeof Known.recognise>,
  choice: CarrierId | undefined,
  proposed: CarrierId | undefined,
) {
  const by = (id: CarrierId | undefined) => reading.found.find(({ carrier }) => carrier === id);
  const chosen = by(choice);
  if (chosen) {
    return { found: chosen, because: "choice" } as const;
  }
  if (reading._tag === "Sure" && reading.because === "number") {
    return { found: reading.found[0], because: "number" } as const;
  }
  // With one wrong sign, the number is of the Carrier that checks its signs.
  const proposal = reading._tag === "Almost" ? undefined : by(proposed);
  if (proposal) {
    return { found: proposal, because: "proposal" } as const;
  }

  return reading._tag === "Sure"
    ? ({ found: reading.found[0], because: "habit" } as const)
    : { found: undefined, because: undefined };
}
