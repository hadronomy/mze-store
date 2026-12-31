import { defineConfig } from "@medusajs/framework/utils";
import { resolve } from "node:path";
import { ENV as RESOLVED } from "varlock/init-server";
import { adminFavicon } from "~/admin/favicon";
import { STRIPE_MODULE_ID, WITHOUT_STRIPE_ACCOUNT } from "~/payment/stripe";
import type { CatalogOptions } from "~/modules/catalog/types";
import type { CoercedEnvSchema } from "./env";

// The value comes from `varlock/init-server`, which is CommonJS, and the type
// comes from the generated module, which is not. Jest refuses to `require()`
// any package marked `"type": "module"`, so importing the generated module for
// its value would break every integration test — Node bridges that with
// `require(esm)` and jest's own module system does not. `import type` erases,
// so this file never loads the ESM half. See ADR-0012.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Varlock validated the values against the schema that generates this type.
const ENV = RESOLVED as Readonly<CoercedEnvSchema>;

const redisUrl = ENV.REDIS_URL;
const sendsEmail = ENV.RESEND_API_KEY !== undefined;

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
    },
  },
  // Keep these modules unconditional. The environment parser requires Redis
  // before Medusa reads this config. Optional registration would let the
  // backend use in-memory defaults and lose shared state across processes or
  // restarts, which is the correctness failure described in ADR-0006.
  modules: [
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
      resolve: "@medusajs/medusa/cache-redis",
      options: { redisUrl },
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
      resolve: "./src/modules/catalog",
      options: {
        odoo: {
          apiKey: ENV.ODOO_API_KEY,
          baseUrl: ENV.ODOO_BASE_URL,
          database: ENV.ODOO_DATABASE,
        },
      } satisfies CatalogOptions,
    },
  ],
});
