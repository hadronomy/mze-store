import { OdooBridge } from "@mze-store/odoo-bridge";
import { Data, Effect, Layer, Redacted } from "effect";
import { FetchHttpClient } from "effect/http";

/** How Medusa reaches Odoo. Without an API key, the catalog cannot be imported. */
export interface OdooConnection {
  readonly apiKey: string | undefined;
  readonly baseUrl: string;
  readonly database: string;
}

export class NotConnected extends Data.TaggedError("NotConnected") {
  override readonly message = "Odoo is not connected. Set ODOO_API_KEY, then start Medusa again.";
}

/** Odoo over the private route. Medusa runs without it, but cannot import. */
export const layer = ({ apiKey, baseUrl, database }: OdooConnection) =>
  Layer.unwrap(
    Effect.gen(function* () {
      if (apiKey === undefined) {
        return yield* new NotConnected();
      }
      return OdooBridge.layer({ apiKey: Redacted.make(apiKey), baseUrl, database });
    }),
  ).pipe(Layer.provide(FetchHttpClient.layer));
