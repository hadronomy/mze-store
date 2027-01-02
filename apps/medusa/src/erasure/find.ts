import type { MedusaContainer } from "@medusajs/framework/types";
import { PLACES } from "./places";
import type { Trace } from "./trace";

/** Everything that the shop has about a person, place by place. */
export const findPerson = (container: MedusaContainer, trace: Trace) =>
  Promise.all(
    PLACES.map(async ({ name, find }) => ({ place: name, found: await find(container, trace) })),
  );
