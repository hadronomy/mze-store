import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { ACCESS_MODULE } from "~/modules/access";
import { POCKET_ID } from "~/pocket-id";
import { messageOf } from "~/workflows/error-message";
import type { AccessDetail } from "./detail";
import type { SignedIn, Who } from "./who";

/** What a request changed, in more words than its address has. The route knows, and the note comes later. */
const details = new WeakMap<MedusaRequest, AccessDetail>();

export const tell = (req: MedusaRequest, detail: AccessDetail): void => {
  details.set(req, detail);
};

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
  req: MedusaRequest,
  { who, abilities, method, path }: Deed,
): Promise<void> {
  const container = req.scope;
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
        detail: details.get(req) ?? null,
      });
    }
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`Could not keep what ${who.id} did: ${method} ${path}. ${messageOf(error)}`);
  }
}

/** Keeps what Pocket ID changed: who came, who left, and who is in which group. */
export async function noteFromPocketId(
  container: MedusaContainer,
  detail: AccessDetail | undefined,
): Promise<void> {
  if (!detail) {
    return;
  }
  await container.resolve(ACCESS_MODULE).createAccessEvents({
    at: new Date(),
    who_id: POCKET_ID,
    who_name: "Pocket ID",
    who_kind: "pocket-id",
    ability: null,
    method: "POST",
    path: "/scim/v2",
    detail,
  });
}

/** Keeps when a person from Pocket ID opened the admin. */
export function noteSignIn(
  req: MedusaRequest & { readonly auth_context?: SignedIn },
  res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  res.on("finish", () => {
    if (res.statusCode < 400 && req.auth_context?.actor_type === "user") {
      void keepSeen(req.scope, req.auth_context.actor_id);
    }
  });
  next();
}

async function keepSeen(container: MedusaContainer, userId: string): Promise<void> {
  const access = container.resolve(ACCESS_MODULE);
  try {
    await access.updateAccessOperators({
      selector: { user_id: userId },
      data: { seen_at: new Date() },
    });
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`Could not keep the sign-in of ${userId}. ${messageOf(error)}`);
  }
}
