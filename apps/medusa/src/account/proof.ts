import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import type { JWTVerifyGetKey } from "jose";
import { ENV } from "~/environment";

/** `packages/auth/src/index.ts` writes the same two names. That package is ESM, so nothing here can import it. */
const PROOF = { issuer: "mze-account", audience: "mze-commerce", algorithms: ["EdDSA"] };

/** An Account whose email the Account service saw proven. */
export interface Account {
  /** Never changes. The email does. */
  readonly id: string;
  readonly email: string;
}

const Claims = z.object({
  sub: z.string().min(1),
  email: z.email().toLowerCase(),
  email_verified: z.literal(true),
});

const Coded = z.object({ code: z.string() });

/** With these the Account service did not answer well, so they say nothing about the proof. */
const OUTAGES = new Set(["ERR_JOSE_GENERIC", "ERR_JWKS_INVALID", "ERR_JWKS_TIMEOUT"]);

let keys: JWTVerifyGetKey | undefined;

const refuse = (): never => {
  throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "This proof of an Account is not good.");
};

const verify = async (proof: string) => {
  const { createRemoteJWKSet, jwtVerify } = await import("jose");
  // It keeps the keys, and reads them again when a proof has a new one.
  keys ??= createRemoteJWKSet(new URL("/api/auth/jwks", ENV.ACCOUNT_SERVICE_URL));
  try {
    return (await jwtVerify(proof, keys, PROOF)).payload;
  } catch (error) {
    const code = Coded.safeParse(error).data?.code;
    if (code === undefined || OUTAGES.has(code)) {
      throw error;
    }
    return refuse();
  }
};

/**
 * Reads who a proof is about. A proof lives for one minute.
 *
 * @throws UNAUTHORIZED when the proof is not good. Each other error means that nobody could check it.
 */
export async function readProof(proof: string): Promise<Account> {
  const claims = Claims.safeParse(await verify(proof));

  return claims.success ? { id: claims.data.sub, email: claims.data.email } : refuse();
}
