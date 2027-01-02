import type { Carrier } from "@mze-store/carriers";
import { useQuery } from "@tanstack/react-query";
import { Option } from "effect";
import { needsPapers } from "../../parcels/customs";
import { Known } from "../../parcels/known";
import type { CarrierId } from "../../parcels/known";
import type { CarriersResponse, OrderToPack } from "../../parcels/types";
import { carriers } from "./parcels";

/** A Carrier Service that can make a label now. */
export interface Offer {
  readonly carrier: CarrierId;
  readonly service: Carrier.Service;
}

const offersIn = ({ makers }: CarriersResponse): ReadonlyArray<Offer> =>
  makers.flatMap(({ carrier, services }) =>
    Option.match(Known.find(carrier), {
      onNone: () => [],
      onSome: (known) =>
        known.services.flatMap((service) =>
          services.includes(service.code) ? [{ carrier, service }] : [],
        ),
    }),
  );

/** Who can make the label of a Parcel, and whether customs papers stand in the way. */
export function useOffers(goal: Pick<OrderToPack, "receiver"> | undefined) {
  const { data, isPending } = useQuery(carriers);
  const offers = data ? offersIn(data) : [];
  const isHeld =
    offers.length > 0 &&
    data !== undefined &&
    goal !== undefined &&
    needsPapers(data.sends_from, goal.receiver.postal_code);

  return { isPending, offers: isHeld ? [] : offers, needsPapers: isHeld };
}
