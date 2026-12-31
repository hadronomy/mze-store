import { OdooBridge } from "@mze-store/odoo-bridge";
import { Array, Console, Effect } from "effect";
import { ENV as RESOLVED } from "varlock/init-server";
import * as MedusaOdoo from "~/odoo/connection";
// oxlint-disable-next-line import/no-relative-parent-imports -- Varlock writes this file beside the schema.
import type { CoercedEnvSchema } from "../../env";

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Varlock validated the values against the schema that generates this type.
const ENV = RESOLVED as Readonly<CoercedEnvSchema>;

const ODOO = MedusaOdoo.layer({
  apiKey: ENV.ODOO_API_KEY,
  baseUrl: ENV.ODOO_BASE_URL,
  database: ENV.ODOO_DATABASE,
});

const check = OdooBridge.checkContract.pipe(
  Effect.flatMap(({ contractVersion, fixture, method, model }) =>
    Console.log(
      JSON.stringify({
        catalog_items: fixture.items.length,
        contract_version: contractVersion,
        method: `${model}/${method}`,
        variant_count: Array.reduce(fixture.items, 0, (sum, { variants }) => sum + variants.length),
        status: "ok",
      }),
    ),
  ),
  Effect.provide(ODOO),
  Effect.catch((error) =>
    Console.error(`ODOO_ROLLOUT_BLOCKER ${error._tag}: ${error.message}`).pipe(
      Effect.andThen(Effect.sync(() => (process.exitCode = 1))),
    ),
  ),
  Effect.catchDefect(() =>
    // A defect can carry anything, the API key too, so it is not printed.
    Console.error("ODOO_ROLLOUT_BLOCKER unexpected defect.").pipe(
      Effect.andThen(Effect.sync(() => (process.exitCode = 1))),
    ),
  ),
);

void Effect.runPromise(check);
