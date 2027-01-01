import type { Effect } from "effect";
import type { HttpClient } from "effect/http";
import { HttpClientRequest } from "effect/http";

import { ODOO_BRIDGE_MODEL, ODOO_STOCK_METHOD, StockReadingSchema } from "~/contract";
import type { StockReading } from "~/contract";
import { InvalidStockResponse } from "~/error";
import type { ReadStockError } from "~/error";
import { executeJson } from "./http-client";
import type { Settings } from "./options";

/** JSON-2 takes the arguments of a method as an object, and this method has none. */
const REQUEST = HttpClientRequest.post(`/json/2/${ODOO_BRIDGE_MODEL}/${ODOO_STOCK_METHOD}`).pipe(
  HttpClientRequest.bodyJsonUnsafe({}),
);

export const readStock = (
  client: HttpClient.HttpClient,
  settings: Settings,
): Effect.Effect<StockReading, ReadStockError> =>
  executeJson(
    client,
    REQUEST,
    StockReadingSchema,
    () => new InvalidStockResponse({}),
    settings.requestTimeout,
  );
