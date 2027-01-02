import { redisStorage } from "@better-auth/redis-storage";
import { createDb } from "@mze-store/db";
import { Redis } from "ioredis";

// oxlint-disable-next-line import/no-relative-parent-imports -- Varlock writes this file beside the schema.
import { ENV } from "../env";
import { throughResend, toTheLog } from "./email/mail";
import { createAuth } from "./index";
import { providers } from "./providers";

/** The providers that have both settings. The schema must declare them, or this does not compile. */
const ready = () =>
  providers.flatMap((provider) => {
    const clientId = ENV[`${provider.secrets}_CLIENT_ID` as const];
    const clientSecret = ENV[`${provider.secrets}_CLIENT_SECRET` as const];

    return clientId && clientSecret ? [{ ...provider, clientId, clientSecret }] : [];
  });

/** What a page needs to draw the buttons. */
export const signInButtons = () => ready().map(({ id, title }) => ({ id, title }));

let auth: ReturnType<typeof createAuth> | undefined;

function start() {
  const { RESEND_API_KEY: resendKey, EMAIL_FROM: from } = ENV;
  const counters = redisStorage({
    // A sign-in that cannot count must fail soon, and not wait for Redis to come back.
    client: new Redis(ENV.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 }),
    keyPrefix: "auth:",
  });

  return createAuth({
    database: createDb(ENV.DATABASE_URL),
    secret: ENV.BETTER_AUTH_SECRET,
    baseURL: ENV.BETTER_AUTH_URL,
    trustedOrigins: [ENV.CORS_ORIGIN],
    send: resendKey && from ? throughResend(resendKey, from) : toTheLog,
    count: (key, seconds) => counters.increment(key, seconds),
    serviceKey: ENV.ACCOUNT_SERVICE_KEY,
    addressHeader: ENV.CLIENT_ADDRESS_HEADER,
    providers: ready(),
  });
}

export const getAuth = () => (auth ??= start());
