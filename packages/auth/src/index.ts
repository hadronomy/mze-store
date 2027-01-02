import type { Db } from "@mze-store/db";
import * as schema from "@mze-store/db/schema/auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { getAuthenticatorName, passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins/email-otp";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { jwt } from "better-auth/plugins/jwt";
import { lastLoginMethod } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";

import { noticeNewDevice } from "./devices";
import { isCodeUse, writeCode } from "./email/letters";
import type { Send } from "./email/mail";
import { joinIfSure } from "./joining";
import { byComputer, byMailbox } from "./limits";
import type { Count } from "./limits";
import { moving } from "./moving";
import { operators } from "./operators";
import { Claims } from "./provider";
import type { Ready } from "./provider";

export interface AuthOptions {
  database?: Db;
  secret: string;
  baseURL: string;
  trustedOrigins: Array<string>;
  send: Send;
  count: Count;
  /** Commerce signs each request for an Operator with it. */
  serviceKey: string;
  /** Where the gateway writes the address of the Shopper. It must replace what a client sent. */
  addressHeader: string;
  providers: ReadonlyArray<Ready>;
}

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

/**
 * What an Account shows to commerce in a Token Exchange.
 *
 * `apps/medusa/src/account/proof.ts` asks for the same two names. Medusa cannot import this package.
 */
const PROOF = { issuer: "mze-account", audience: "mze-commerce", expirationTime: "1m" } as const;

/** The shop asks a provider who a person is, and nothing after that. So it keeps no key to them. */
const withoutTokens = async <Account extends object>(account: Account) => ({
  data: { ...account, accessToken: null, refreshToken: null, idToken: null },
});

export function createAuth({
  database,
  secret,
  baseURL,
  trustedOrigins,
  send,
  count,
  serviceKey,
  addressHeader,
  providers,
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
    // Who wants a new way in, or the list of devices, must have entered in the last hour.
    session: { expiresIn: 30 * DAY, updateAge: DAY, freshAge: HOUR },
    rateLimit: { enabled: true, customStorage: byComputer(count) },
    advanced: { ipAddress: { ipAddressHeaders: [addressHeader] } },
    user: { validateUserInfo: joinIfSure(providers) },
    // `joinIfSure` is the rule. This only lets a person who is in add a provider that vouches for nothing.
    account: { accountLinking: { trustedProviders: providers.map(({ id }) => id) } },
    databaseHooks: {
      account: { create: { before: withoutTokens }, update: { before: withoutTokens } },
    },
    hooks: { before: byMailbox(count), after: noticeNewDevice(send) },
    disabledPaths: [
      // The code plugin can also set a password. An Account has none.
      "/email-otp/request-password-reset",
      "/email-otp/reset-password",
      "/forget-password/email-otp",
      // Only the Storefront server asks for a proof. A browser has its session, and needs no more.
      "/token",
    ],
    plugins: [
      emailOTP({
        storeOTP: "hashed",
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (isCodeUse(type)) {
            await send({ to: email, ...writeCode(type, otp) });
          }
        },
        // First a code to the mailbox of now, and then one to the new mailbox.
        changeEmail: { enabled: true, verifyCurrentEmail: true },
      }),
      genericOAuth({
        config: providers.map(({ id, issuer, scopes, clientId, clientSecret, vouches }) => ({
          providerId: id,
          discoveryUrl: `${issuer}/.well-known/openid-configuration`,
          requireIdTokenVerification: true,
          clientId,
          clientSecret,
          scopes: [...scopes],
          mapProfileToUser: (profile) => {
            const claims = Claims.safeParse(profile);

            return { emailVerified: claims.success && vouches(claims.data) };
          },
        })),
      }),
      passkey({
        rpName: "MIZONA ECOLÓGICA",
        authenticatorSelection: {
          // The browser can then offer the passkey before it knows who the person is.
          residentKey: "required",
          // A passkey is the only proof, so an open computer alone must not be enough.
          userVerification: "required",
        },
        registration: {
          // Where the passkey lives, such as “iCloud Keychain”, so a person can tell two of them apart.
          afterVerification: async ({ verification: { registrationInfo } }) => {
            const name = getAuthenticatorName(registrationInfo?.aaguid);

            return name === undefined ? {} : { name };
          },
        },
      }),
      jwt({
        jwks: { rotationInterval: 30 * DAY, gracePeriod: DAY },
        jwt: {
          ...PROOF,
          definePayload: ({ user: { email, emailVerified } }) => ({
            email,
            email_verified: emailVerified,
          }),
        },
        disableSettingJwtHeader: true,
      }),
      moving(),
      operators({ key: serviceKey, send }),
      // The page can say “the last time you used Google”.
      lastLoginMethod(),
      tanstackStartCookies(),
    ],
  });
}
