import { Context, Effect, Layer, Schedule } from "effect";
import { HttpClient } from "effect/http";

import type {
  BridgeContractCheck,
  CatalogBatch,
  CatalogBatchInput,
  Image,
  OdooIntegrationKey,
  StockReading,
} from "./contract";
import type {
  CheckContractError,
  ConfigurationError,
  ReadCatalogBatchError,
  ReadImageError,
  ReadInvoicesError,
  ReadStockError,
  SendError,
} from "./error";
import type { Accepted, Invoice, Operation } from "./order-contract";
import { readCatalogBatch as readCatalogBatchRequest } from "~/internal/catalog";
import { checkContract as checkContractRequest } from "~/internal/contract-check";
import { configureHttpClient } from "~/internal/http-client";
import { readImage as readImageRequest } from "~/internal/image";
import { decodeSettings } from "~/internal/options";
import type { Options as OdooBridgeOptions } from "~/internal/options";
import { readInvoices as readInvoicesRequest, send as sendRequest } from "~/internal/orders";
import { readStock as readStockRequest } from "~/internal/stock";

export type Options = OdooBridgeOptions;

export interface Interface {
  readonly checkContract: () => Effect.Effect<BridgeContractCheck, CheckContractError>;
  readonly readCatalogBatch: (
    input?: CatalogBatchInput,
  ) => Effect.Effect<CatalogBatch, ReadCatalogBatchError>;
  /** The image of a Product or a Variant. The catalog names it by its checksum, so most are not read again. */
  readonly readImage: (integrationKey: OdooIntegrationKey) => Effect.Effect<Image, ReadImageError>;
  /** The Invoice of an Order and its credit notes. Empty when Odoo does not know the Order. */
  readonly readInvoices: (
    orderId: string,
  ) => Effect.Effect<ReadonlyArray<Invoice>, ReadInvoicesError>;
  /**
   * The stock of all Variants in one answer, so that a caller that missed a
   * change needs no other read. It says which of `orderIds` it already counts.
   */
  readonly readStock: (
    orderIds?: ReadonlyArray<string>,
  ) => Effect.Effect<StockReading, ReadStockError>;
  /**
   * Tells Odoo what happened in the web shop. It is safe to repeat: Odoo does an
   * operation once, and gives the first answer again.
   */
  readonly send: (operation: Operation) => Effect.Effect<Accepted, SendError>;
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

  const readImage = Effect.fn("OdooBridge.readImage")(function* (
    integrationKey: OdooIntegrationKey,
  ) {
    return yield* readImageRequest(client, settings, integrationKey);
  });

  const readInvoices = Effect.fn("OdooBridge.readInvoices")(function* (orderId: string) {
    return yield* readInvoicesRequest(client, settings, orderId);
  });

  const readStock = Effect.fn("OdooBridge.readStock")(function* (
    orderIds: ReadonlyArray<string> = [],
  ) {
    return yield* readStockRequest(client, settings, orderIds);
  });

  const send = Effect.fn("OdooBridge.send")(function* (operation: Operation) {
    return yield* sendRequest(client, settings, operation);
  });

  return Service.of({ checkContract, readCatalogBatch, readImage, readInvoices, readStock, send });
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

const patiently = <A, E extends { readonly isRetryable: boolean }, R>(
  request: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> =>
  Effect.retry(request, { while: ({ isRetryable }) => isRetryable, schedule: patience });

/**
 * The same Odoo, but a page or an image that fails for a passing reason is read again.
 * It is for work in the background: a person who waits for an answer wants the
 * failure at once.
 */
export const patient: Layer.Layer<Service, never, Service> = Layer.effect(
  Service,
  Effect.map(Service, (bridge) =>
    Service.of({
      ...bridge,
      readCatalogBatch: (input) => patiently(bridge.readCatalogBatch(input)),
      readImage: (integrationKey) => patiently(bridge.readImage(integrationKey)),
    }),
  ),
);

export const checkContract: Effect.Effect<BridgeContractCheck, CheckContractError, Service> =
  Effect.flatMap(Service, (bridge) => bridge.checkContract());

export const readCatalogBatch = (
  input?: CatalogBatchInput,
): Effect.Effect<CatalogBatch, ReadCatalogBatchError, Service> =>
  Effect.flatMap(Service, (bridge) => bridge.readCatalogBatch(input));

export const readImage = (
  integrationKey: OdooIntegrationKey,
): Effect.Effect<Image, ReadImageError, Service> =>
  Effect.flatMap(Service, (bridge) => bridge.readImage(integrationKey));

export const readInvoices = (
  orderId: string,
): Effect.Effect<ReadonlyArray<Invoice>, ReadInvoicesError, Service> =>
  Effect.flatMap(Service, (bridge) => bridge.readInvoices(orderId));

export const readStock = (
  orderIds?: ReadonlyArray<string>,
): Effect.Effect<StockReading, ReadStockError, Service> =>
  Effect.flatMap(Service, (bridge) => bridge.readStock(orderIds));

export const send = (operation: Operation): Effect.Effect<Accepted, SendError, Service> =>
  Effect.flatMap(Service, (bridge) => bridge.send(operation));
