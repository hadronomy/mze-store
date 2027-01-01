import type { Db } from "@mze-store/db";
import * as schema from "@mze-store/db/schema/auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins/email-otp";
import { tanstackStartCookies } from "better-auth/tanstack-start";

import { writeCode } from "./email/code-letter";
import type { Send } from "./email/mail";
import { byComputer, byMailbox } from "./limits";
import type { Count } from "./limits";

export interface AuthOptions {
  database?: Db;
  secret: string;
  baseURL: string;
  trustedOrigins: Array<string>;
  send: Send;
  count: Count;
  /** Where the gateway writes the address of the Shopper. It must replace what a client sent. */
  addressHeader: string;
}

const DAY = 60 * 60 * 24;

export function createAuth({
  database,
  secret,
  baseURL,
  trustedOrigins,
  send,
  count,
  addressHeader,
}: AuthOptions) {
  return betterAuth({
    database:
      database === undefined
        ? undefined
        : drizzleAdapter(database, {
            provider: "pg",
            schema,
            schemaName: "auth",
          }),
    trustedOrigins,
    secret,
    baseURL,
    session: { expiresIn: 30 * DAY, updateAge: DAY },
    rateLimit: { enabled: true, customStorage: byComputer(count) },
    advanced: { ipAddress: { ipAddressHeaders: [addressHeader] } },
    hooks: { before: byMailbox(count) },
    // The code plugin can also set a password. An Account has none.
    disabledPaths: [
      "/email-otp/request-password-reset",
      "/email-otp/reset-password",
      "/forget-password/email-otp",
    ],
    plugins: [
      emailOTP({
        storeOTP: "hashed",
        sendVerificationOTP: ({ email, otp }) => send({ to: email, ...writeCode(otp) }),
      }),
      tanstackStartCookies(),
    ],
  });
}
