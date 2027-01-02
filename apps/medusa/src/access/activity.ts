import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { ACCESS_MODULE } from "~/modules/access";
import { messageOf } from "~/workflows/error-message";
import type { Who } from "./who";

/** Who used which Ability on which day. One note a day says enough, and a write for each request costs too much. */
const noted = new Map<string, string>();

interface Deed {
  readonly who: Who;
  readonly abilities: ReadonlyArray<string>;
  readonly method: string;
  readonly path: string;
}

/**
 * Keeps what somebody did, after Medusa answered. A note that fails does not undo
 * the work of the Operator: it goes to the log of the server.
 */
export async function note(
  container: MedusaContainer,
  { who, abilities, method, path }: Deed,
): Promise<void> {
  const access = container.resolve(ACCESS_MODULE);
  const at = new Date();
  const today = at.toISOString().slice(0, 10);

  try {
    for (const ability of abilities) {
      const key = `${who.id} ${ability}`;
      if (noted.get(key) !== today) {
        noted.set(key, today);
        await access.noteUse({ who_id: who.id, ability, used_at: at });
      }
    }
    if (method !== "GET" && method !== "HEAD") {
      await access.createAccessEvents({
        at,
        who_id: who.id,
        who_name: who.name,
        who_kind: who.kind,
        // The last one is the most specific: to publish is more than to write.
        ability: abilities.at(-1) ?? null,
        method,
        path,
      });
    }
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`Could not keep what ${who.id} did: ${method} ${path}. ${messageOf(error)}`);
  }
}
