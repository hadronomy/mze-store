import { createHash } from "node:crypto";

import type { BetterAuthRateLimitStorage } from "@better-auth/core";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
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

interface CodeRequest {
  readonly mailbox: string;
  /** Only the person who is in with this mailbox can ask. */
  readonly isOwn: boolean;
}

/** Each request that sends a code, and the mailbox that gets it. */
const CODE_REQUESTS = new Map<string, z.ZodType<CodeRequest>>([
  [
    "/email-otp/send-verification-otp",
    z
      .looseObject({ email: z.string(), type: z.enum(["sign-in", "email-verification"]) })
      // This letter says that somebody is in the Account, so a stranger must not be able to send it.
      .transform(({ email, type }) => ({
        mailbox: email.trim().toLowerCase(),
        isOwn: type === "email-verification",
      })),
  ],
  [
    "/email-otp/request-email-change",
    z
      .looseObject({ newEmail: z.string() })
      .transform(({ newEmail }) => ({ mailbox: newEmail.trim().toLowerCase(), isOwn: false })),
  ],
]);

/** The counter holds no address that a person can read. */
const keyOf = (mailbox: string) =>
  `mailbox:${createHash("sha256").update(mailbox).digest("base64url")}`;

/** Runs before Better Auth writes a new code, so a refused request leaves the last code alive. */
export const byMailbox = (count: Count) =>
  createAuthMiddleware(async (ctx) => {
    const request = CODE_REQUESTS.get(ctx.path)?.safeParse(ctx.body);
    if (request === undefined) {
      return;
    }
    if (!request.success) {
      throw new APIError("BAD_REQUEST", { code: "INVALID_CODE_REQUEST" });
    }
    const { mailbox, isOwn } = request.data;
    if (isOwn && (await getSessionFromCtx(ctx))?.user.email !== mailbox) {
      throw new APIError("UNAUTHORIZED", { code: "NOT_YOUR_MAILBOX" });
    }
    if ((await count(keyOf(mailbox), CODES.window)) > CODES.max) {
      throw new APIError("TOO_MANY_REQUESTS", { code: "TOO_MANY_CODES" });
    }
  });
