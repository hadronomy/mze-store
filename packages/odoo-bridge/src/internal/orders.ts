import { Effect, Match, Schema } from "effect";
import type { HttpClient } from "effect/http";
import { HttpClientRequest } from "effect/http";

import { ODOO_BRIDGE_MODEL } from "~/contract";
import { InvalidOrderResponse, OperationRefused } from "~/error";
import type { ReadInvoicesError, SendError } from "~/error";
import {
  AnswerSchema,
  InvoicesSchema,
  ODOO_INVOICES_METHOD,
  ODOO_OPERATIONS,
  OperationSchema,
} from "~/order-contract";
import type { Accepted, Invoice, Operation } from "~/order-contract";
import { executeJson } from "./http-client";
import type { Settings } from "./options";

const encodeOperation = Schema.encodeSync(OperationSchema);

const post = (method: string, body: Readonly<Record<string, Schema.Json>>) =>
  HttpClientRequest.post(`/json/2/${ODOO_BRIDGE_MODEL}/${method}`).pipe(
    HttpClientRequest.bodyJsonUnsafe(body),
  );

export const send = (
  client: HttpClient.HttpClient,
  settings: Settings,
  operation: Operation,
): Effect.Effect<Accepted, SendError> => {
  const { kind, request } = encodeOperation(operation);
  const { argument, method } = ODOO_OPERATIONS[kind];

  return executeJson(
    client,
    post(method, { [argument]: request }),
    AnswerSchema,
    () => new InvalidOrderResponse({}),
    settings.requestTimeout,
  ).pipe(
    Effect.flatMap((answer) =>
      Match.value(answer).pipe(
        Match.when({ status: "accepted" }, (accepted) => Effect.succeed(accepted)),
        Match.when({ status: "refused" }, ({ code, message }) =>
          Effect.fail(new OperationRefused({ code, reason: message })),
        ),
        Match.exhaustive,
      ),
    ),
  );
};

export const readInvoices = (
  client: HttpClient.HttpClient,
  settings: Settings,
  orderId: string,
): Effect.Effect<ReadonlyArray<Invoice>, ReadInvoicesError> =>
  executeJson(
    client,
    post(ODOO_INVOICES_METHOD, { order_id: orderId }),
    InvoicesSchema,
    () => new InvalidOrderResponse({}),
    settings.requestTimeout,
  ).pipe(Effect.map(({ invoices }) => invoices ?? []));
