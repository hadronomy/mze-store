import { Context, Effect, Layer, Schedule } from "effect";
import { HttpClient } from "effect/http";

import type { BridgeContractCheck, CatalogBatch, CatalogBatchInput } from "./contract";
import type { CheckContractError, ConfigurationError, ReadCatalogBatchError } from "./error";
import { readCatalogBatch as readCatalogBatchRequest } from "~/internal/catalog";
import { checkContract as checkContractRequest } from "~/internal/contract-check";
import { configureHttpClient } from "~/internal/http-client";
import { decodeSettings } from "~/internal/options";
import type { Options as OdooBridgeOptions } from "~/internal/options";

export type Options = OdooBridgeOptions;

export interface Interface {
  readonly checkContract: () => Effect.Effect<BridgeContractCheck, CheckContractError>;
  readonly readCatalogBatch: (
    input?: CatalogBatchInput,
  ) => Effect.Effect<CatalogBatch, ReadCatalogBatchError>;
}

export class Service extends Context.Service<Service, Interface>()(
  "@mze-store/odoo-bridge/OdooBridge",
) {}

export const make = Effect.fn("OdooBridge.make")(function* (options: Options) {
  const settings = yield* Effect.fromResult(decodeSettings(options));
  const client = configureHttpClient(yield* HttpClient.HttpClient, settings);

  const readCatalogBatch = Effect.fn("OdooBridge.readCatalogBatch")(function* (
    input?: CatalogBatchInput,
  ) {
    return yield* readCatalogBatchRequest(client, settings, input);
  });

  const checkContract = Effect.fn("OdooBridge.checkContract")(function* () {
    return yield* checkContractRequest(client, settings);
  });

  return Service.of({ checkContract, readCatalogBatch });
});

export const layer = (
  options: Options,
): Layer.Layer<Service, ConfigurationError, HttpClient.HttpClient> =>
  Layer.effect(Service, make(options));

/** Waits 2, 4, 8, 16 and 30 seconds, and then gives up. With slow requests that is about three minutes. */
const patience = Schedule.max([
  Schedule.min([Schedule.exponential("2 seconds"), Schedule.spaced("30 seconds")]),
  Schedule.recurs(5),
]);

/**
 * The same Odoo, but a page that fails for a passing reason is read again.
 * It is for work in the background: a person who waits for an answer wants the
 * failure at once.
 */
export const patient: Layer.Layer<Service, never, Service> = Layer.effect(
  Service,
  Effect.map(Service, (bridge) =>
    Service.of({
      ...bridge,
      readCatalogBatch: (input) =>
        bridge
          .readCatalogBatch(input)
          .pipe(Effect.retry({ while: ({ isRetryable }) => isRetryable, schedule: patience })),
    }),
  ),
);

export const checkContract: Effect.Effect<BridgeContractCheck, CheckContractError, Service> =
  Effect.flatMap(Service, (bridge) => bridge.checkContract());

export const readCatalogBatch = (
  input?: CatalogBatchInput,
): Effect.Effect<CatalogBatch, ReadCatalogBatchError, Service> =>
  Effect.flatMap(Service, (bridge) => bridge.readCatalogBatch(input));
