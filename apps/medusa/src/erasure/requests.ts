import { createHash, randomBytes } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ENV } from "~/environment";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";
import type { StoredRequest } from "~/modules/erasure/service";
import { databaseOf } from "./database";
import { openOrdersIn } from "./open-orders";
import { traceOf } from "./trace";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A person who did not ask, or who changes their mind, has this long to say so. */
const WAIT_MS = 3 * DAY_MS;

export const dueAfter = (askedAt: Date) => new Date(askedAt.getTime() + WAIT_MS);

/** The secret of a link. The database has only its hash, so a copy of it stops nothing. */
export const makeSecret = () => randomBytes(24).toString("base64url");
export const hashOf = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** Where the letter leads. The page stops the request after one press. */
export const pageOf = (secret: string) => new URL(`/tus-datos/${secret}`, ENV.MEDUSA_URL).href;

/** The request that a link is about, also after its end. */
export async function requestBehind(
  container: MedusaContainer,
  secret: string,
): Promise<StoredRequest | undefined> {
  const [request] = await container
    .resolve<ErasureModuleService>(ERASURE_MODULE)
    .listErasureRequests({ stop_hash: hashOf(secret) });

  return request;
}

/** The request of a person that did not end yet. Any Customer of theirs leads to it. */
export async function openRequestOf(
  container: MedusaContainer,
  customers: ReadonlyArray<string>,
): Promise<StoredRequest | undefined> {
  const [request] = await container
    .resolve<ErasureModuleService>(ERASURE_MODULE)
    .listErasureRequests({ customer_id: [...customers], state: ["waiting", "working"] });

  return request;
}

/** How far the request of a person is. */
export interface OpenErasure {
  readonly id: string;
  readonly state: "waiting" | "working";
  readonly asked_at: string;
  readonly due_at: string;
  /** The Orders that must end first, by number. */
  readonly waits_for: ReadonlyArray<number>;
}

/** What to tell a person, or an Operator, about the open request of a Customer. */
export async function readOpenErasure(
  container: MedusaContainer,
  customerId: string,
): Promise<OpenErasure | null> {
  const { customers, orders } = await traceOf(container, customerId);
  const request = await openRequestOf(container, customers);

  return request
    ? {
        id: request.id,
        state: request.state === "working" ? "working" : "waiting",
        asked_at: request.asked_at.toISOString(),
        due_at: request.due_at.toISOString(),
        waits_for: await openOrdersIn(container, orders),
      }
    : null;
}

/**
 * Takes a request out of `waiting`, and says whether this call was the one that did it.
 *
 * The person can press Stop in the second that the work starts. One of the two wins, and the
 * other one hears it.
 */
export const takeRequest = async (
  container: MedusaContainer,
  id: string,
  change: { readonly state: "working" } | { readonly state: "stopped"; readonly ended_at: Date },
): Promise<boolean> => {
  const taken = await databaseOf(container)("erasure_request")
    .where({ id, state: "waiting" })
    .update({ ...change, updated_at: new Date() });

  return taken === 1;
};
