import type { Effect } from "effect";
import type { HttpClient } from "effect/http";
import { HttpClientRequest } from "effect/http";

import { ODOO_BRIDGE_MODEL, ODOO_STOCK_METHOD, StockReadingSchema } from "~/contract";
import type { StockReading } from "~/contract";
import { InvalidStockResponse } from "~/error";
import type { ReadStockError } from "~/error";
import { executeJson } from "./http-client";
import type { Settings } from "./options";

export const readStock = (
  client: HttpClient.HttpClient,
  settings: Settings,
  orderIds: ReadonlyArray<string>,
): Effect.Effect<StockReading, ReadStockError> =>
  executeJson(
    client,
    HttpClientRequest.post(`/json/2/${ODOO_BRIDGE_MODEL}/${ODOO_STOCK_METHOD}`).pipe(
      HttpClientRequest.bodyJsonUnsafe({ orders: orderIds }),
    ),
    StockReadingSchema,
    () => new InvalidStockResponse({}),
    settings.requestTimeout,
  );
