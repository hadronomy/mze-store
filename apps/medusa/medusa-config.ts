import { defineConfig } from "@medusajs/framework/utils";
import { resolve } from "node:path";
import { adminFavicon } from "~/admin/favicon";
import { ENV } from "~/environment";
import { STRIPE_MODULE_ID, WITHOUT_STRIPE_ACCOUNT } from "~/payment/stripe";
import { POCKET_ID } from "~/pocket-id";
import type { OdooOptions } from "~/modules/odoo/types";

const redisUrl = ENV.REDIS_URL;
const sendsEmail = ENV.RESEND_API_KEY !== undefined;
const hasPocketId = ENV.POCKET_ID_URL !== undefined;

export default defineConfig({
  admin: {
    // Medusa merges this into its own Vite config, and our alias comes first.
    vite: () => ({
      plugins: [adminFavicon()],
      resolve: { alias: { "~": resolve(process.cwd(), "src/admin") } },
    }),
  },
  projectConfig: {
    databaseUrl: ENV.DATABASE_URL,
    redisUrl,
    http: {
      storeCors: ENV.STORE_CORS,
      adminCors: ENV.ADMIN_CORS,
      authCors: ENV.AUTH_CORS,
      jwtSecret: ENV.JWT_SECRET,
      cookieSecret: ENV.COOKIE_SECRET,
      authMethodsPerActor: {
        user: [
          ...(hasPocketId ? [POCKET_ID] : []),
          ...(ENV.OPERATOR_PASSWORD_SIGN_IN ? ["emailpass"] : []),
        ],
        // An Account comes in through /store/auth/session, and through no other door. See ADR-0014.
        customer: [],
      },
      // Medusa can make a User for whoever signs in. Here only SCIM makes them.
      requireActorAssociation: { [POCKET_ID]: true },
    },
  },
  // Keep these modules unconditional. The environment parser requires Redis
  // before Medusa reads this config. Optional registration would let the
  // backend use in-memory defaults and lose shared state across processes or
  // restarts, which is the correctness failure described in ADR-0006.
  modules: [
    {
      resolve: "@medusajs/medusa/auth",
      options: {
        providers: [
          { resolve: "@medusajs/medusa/auth-emailpass", id: "emailpass" },
          ...(hasPocketId ? [{ resolve: "./src/modules/pocket-id", id: POCKET_ID }] : []),
        ],
      },
    },
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/payment-stripe",
            id: STRIPE_MODULE_ID,
            options: {
              apiKey: ENV.STRIPE_API_KEY ?? WITHOUT_STRIPE_ACCOUNT.apiKey,
              webhookSecret: ENV.STRIPE_WEBHOOK_SECRET ?? WITHOUT_STRIPE_ACCOUNT.webhookSecret,
              // Bizum cannot hold money and take it later, so nothing does. See ADR-0037.
              capture: true,
              // The Stripe Dashboard decides which methods a Shopper sees.
              automaticPaymentMethods: true,
            },
          },
        ],
      },
    },
    {
      resolve: "@medusajs/medusa/notification",
      options: {
        providers: [
          {
            // The messages inside the admin. Development also logs emails here.
            resolve: "@medusajs/medusa/notification-local",
            id: "local",
            options: { channels: sendsEmail ? ["feed"] : ["feed", "email"] },
          },
          ...(sendsEmail
            ? [
                {
                  resolve: "./src/modules/resend",
                  id: "resend",
                  options: {
                    channels: ["email"],
                    apiKey: ENV.RESEND_API_KEY,
                    from: ENV.EMAIL_FROM,
                  },
                },
              ]
            : []),
        ],
      },
    },
    {
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [
          // The schema asks for the rest as soon as the shop is in production.
          ENV.S3_BUCKET === undefined
            ? {
                resolve: "@medusajs/medusa/file-local",
                id: "local",
                options: { backend_url: new URL("/static", ENV.MEDUSA_URL).href },
              }
            : {
                resolve: "@medusajs/medusa/file-s3",
                id: "s3",
                options: {
                  endpoint: ENV.S3_ENDPOINT,
                  bucket: ENV.S3_BUCKET,
                  file_url: ENV.S3_PUBLIC_URL,
                  access_key_id: ENV.S3_ACCESS_KEY_ID,
                  secret_access_key: ENV.S3_SECRET_ACCESS_KEY,
                  // R2 has one region and no access lists: the bucket decides who can read.
                  region: "auto",
                  acl: false,
                },
              },
        ],
      },
    },
    {
      // In the same PostgreSQL. A migration of `information` makes the language. See ADR-0049.
      resolve: "@medusajs/medusa/search",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/search-postgres",
            id: "search-postgres",
            options: { language: "spanish" },
          },
        ],
      },
    },
    {
      // It also keeps the sign-ins that are half done, so each server must see the same ones.
      resolve: "@medusajs/medusa/caching",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/caching-redis",
            id: "caching-redis",
            is_default: true,
            options: { redisUrl },
          },
        ],
      },
    },
    {
      resolve: "@medusajs/medusa/event-bus-redis",
      options: { redisUrl },
    },
    {
      resolve: "@medusajs/medusa/workflow-engine-redis",
      options: { redis: { redisUrl } },
    },
    {
      resolve: "@medusajs/medusa/locking",
      options: {
        providers: [
          {
            id: "locking-redis",
            resolve: "@medusajs/medusa/locking-redis",
            is_default: true,
            options: { redisUrl },
          },
        ],
      },
    },
    {
      resolve: "./src/modules/tax-rate-audit",
    },
    {
      resolve: "./src/modules/access",
    },
    {
      resolve: "./src/modules/erasure",
    },
    {
      resolve: "./src/modules/carriers",
    },
    {
      resolve: "./src/modules/catalog",
    },
    {
      resolve: "./src/modules/information",
    },
    {
      resolve: "./src/modules/odoo",
      options: {
        connection: {
          apiKey: ENV.ODOO_API_KEY,
          baseUrl: ENV.ODOO_BASE_URL,
          database: ENV.ODOO_DATABASE,
        },
      } satisfies OdooOptions,
    },
  ],
});
