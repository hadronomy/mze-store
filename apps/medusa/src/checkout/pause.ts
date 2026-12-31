import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { dayInShop, isPausedOn, PauseSchema } from "./settings";
import type { Pause } from "./settings";

const StoredStore = z.object({
  id: z.string(),
  metadata: z.looseObject({ pause: PauseSchema.nullish().catch(null) }).nullish(),
});

/** Reads the pause of the shop. One that is over does not exist any more. */
export async function readPause(container: MedusaContainer): Promise<{
  readonly storeId: string;
  readonly metadata: z.infer<typeof StoredStore>["metadata"];
  readonly pause: Pause | null;
}> {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity: "store", fields: ["id", "metadata"] });
  const { id, metadata } = StoredStore.parse(data[0]);
  const pause = metadata?.pause ?? null;

  return { storeId: id, metadata, pause: isPausedOn(pause, dayInShop(new Date())) ? pause : null };
}

const day = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });

/** Refuses a new payment during a pause. One that already started can still end in an Order. */
export async function refuseDuringPause(container: MedusaContainer): Promise<void> {
  const { pause } = await readPause(container);
  if (pause) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      pause.until
        ? `The shop takes no new Orders until ${day.format(new Date(pause.until))}.`
        : "The shop takes no new Orders at the moment.",
    );
  }
}
