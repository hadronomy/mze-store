import { useState } from "react";
import type { NewLabel } from "../../parcels/schema";
import type { Proposal } from "../../parcels/types";
import type { Offer } from "./offers";
import { formatKilos, gramsIn } from "./weight";

/** The service that the shop most likely wants. */
export type Proposed = Pick<Proposal, "carrier" | "code">;

interface Plan {
  /** What an Operator typed for each box. Nothing while the weight of the Products is good. */
  readonly typed?: ReadonlyArray<string>;
  readonly offer?: Offer;
}

const isSame = (one: Offer) => (other: Offer) =>
  one.carrier === other.carrier && one.service.code === other.service.code;

/** What an Operator says of the boxes, before the Carrier makes a label. */
export function useLabelPlan(
  offers: ReadonlyArray<Offer>,
  proposal: Proposed | undefined,
  weight: number | null,
) {
  const [{ typed, offer: picked }, setPlan] = useState<Plan>({});
  const texts = typed ?? [weight === null ? "" : formatKilos(weight)];
  const boxes = texts.map(gramsIn);
  const proposed = offers.find(
    ({ carrier, service }) => carrier === proposal?.carrier && service.code === proposal.code,
  );
  // A contract can lose a service while the page is open.
  const offer = offers.find(
    picked ? isSame(picked) : (each) => offers.length === 1 || each === proposed,
  );
  const grams = boxes.flatMap((box) => box ?? []);
  const write = (next: ReadonlyArray<string>) =>
    setPlan({ typed: next, ...(picked && { offer: picked }) });

  return {
    texts,
    boxes,
    offer,
    isFromProducts: typed === undefined && weight !== null,
    /** Nothing until somebody said everything. */
    label:
      offer && grams.length === texts.length
        ? ({
            carrier: offer.carrier,
            service: offer.service.code,
            boxes: grams,
          } satisfies NewLabel)
        : undefined,
    isChosen: (other: Offer) => offer !== undefined && isSame(offer)(other),
    choose: (next: Offer) => setPlan({ ...(typed && { typed }), offer: next }),
    weigh: (box: number, text: string) => write(texts.with(box, text)),
    addBox: () => write([...texts, ""]),
    dropBox: (box: number) => write(texts.toSpliced(box, 1)),
  };
}

export type LabelPlan = ReturnType<typeof useLabelPlan>;
