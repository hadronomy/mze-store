import { createHash } from "node:crypto";

import type { BetterAuthRateLimitStorage } from "@better-auth/core";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { z } from "zod";

/** Adds one to a counter that forgets after some seconds, in one step, and gives the new number. */
export type Count = (key: string, seconds: number) => Promise<number>;

/**
 * How many codes one mailbox can get.
 *
 * Better Auth counts the requests of one computer, and a robot has many computers. With three tries
 * for each code, this leaves 15 guesses an hour for one of a million codes.
 */
const CODES = { max: 5, window: 60 * 60 } as const;

/** The limits of Better Auth for each address on the internet, on a counter that all servers share. */
export const byComputer = (count: Count): BetterAuthRateLimitStorage => ({
  consume: async (key, { max, window }) => {
    const allowed = (await count(`computer:${key}`, window)) <= max;

    return { allowed, retryAfter: allowed ? null : window };
  },
});

const SEND_CODE = "/email-otp/send-verification-otp";
const SendCode = z.looseObject({ email: z.string(), type: z.literal("sign-in") });

/** The counter holds no address that a person can read. */
const keyOf = (email: string) =>
  `mailbox:${createHash("sha256").update(email.trim().toLowerCase()).digest("base64url")}`;

/** Runs before Better Auth writes a new code, so a refused request leaves the last code alive. */
export const byMailbox = (count: Count) =>
  createAuthMiddleware(async ({ path, body }) => {
    if (path !== SEND_CODE) {
      return;
    }
    const request = SendCode.safeParse(body);
    if (!request.success) {
      throw new APIError("BAD_REQUEST", { code: "INVALID_CODE_REQUEST" });
    }
    if ((await count(keyOf(request.data.email), CODES.window)) > CODES.max) {
      throw new APIError("TOO_MANY_REQUESTS", { code: "TOO_MANY_CODES" });
    }
  });
