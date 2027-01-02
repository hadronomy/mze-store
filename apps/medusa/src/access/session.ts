import type { MedusaRequest } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import { Attempt } from "~/pocket-id";

/**
 * The passkey proof lives in the session of one browser. It has the name of the
 * person in it, because the next person at the same computer gets the same session.
 */
const ProofSession = z.looseObject({
  proof: z.object({ user_id: z.string(), at: z.number() }).optional(),
  proof_attempt: Attempt.optional(),
  look: z.object({ user_id: z.string(), group: z.string() }).optional(),
});

const read = ({ session }: MedusaRequest) => ProofSession.safeParse(session).data;

/** When this person last used their passkey in this browser, in epoch milliseconds. 0 means never. */
export const provedAtIn = (req: MedusaRequest, userId: string): number => {
  const proof = read(req)?.proof;
  return proof?.user_id === userId ? proof.at : 0;
};

export const keepProof = (req: MedusaRequest, userId: string, at: number): void => {
  Object.assign(req.session, { proof: { user_id: userId, at } });
};

export const keepAttempt = (req: MedusaRequest, attempt: Attempt): void => {
  Object.assign(req.session, { proof_attempt: attempt });
};

/** The Operator Group through whose eyes this person looks at the admin now. */
export const lookIn = (req: MedusaRequest, userId: string): string | undefined => {
  const look = read(req)?.look;
  return look?.user_id === userId ? look.group : undefined;
};

export const keepLook = (req: MedusaRequest, userId: string, group: string | null): void => {
  Object.assign(req.session, { look: group === null ? undefined : { user_id: userId, group } });
};

/** Gives the attempt one time, so that nobody can send the same answer twice. */
export const takeAttempt = (req: MedusaRequest): Attempt | undefined => {
  const attempt = read(req)?.proof_attempt;
  Object.assign(req.session, { proof_attempt: undefined });
  return attempt;
};
