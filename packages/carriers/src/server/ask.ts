import { Effect, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";
import { NoAnswer } from "~/connection";

/** A person waits for it, so a company that is this slow is the same as one that is away. */
const PATIENCE = "15 seconds";

const isAway = (status: number): boolean => status === 408 || status === 429 || status >= 500;

/**
 * Sends a request and gives the answer, also when the answer is a no: each company says that with a
 * status of its own.
 */
export type Ask = (
  request: HttpClientRequest.HttpClientRequest,
) => Effect.Effect<HttpClientResponse.HttpClientResponse, NoAnswer>;

export const make = Effect.map(
  HttpClient.HttpClient,
  (client): Ask =>
    (request) =>
      client.execute(request).pipe(
        Effect.timeout(PATIENCE),
        Effect.catchTags({
          HttpClientError: () => Effect.fail(new NoAnswer({ why: "It cannot be reached." })),
          TimeoutError: () => Effect.fail(new NoAnswer({ why: "It took too long to answer." })),
        }),
        Effect.filterOrFail(
          ({ status }) => !isAway(status),
          ({ status }) => new NoAnswer({ why: `It has a problem of its own (${status}).` }),
        ),
      ),
);

export const strange = () => new NoAnswer({ why: "It sent an answer that Medusa cannot read." });

/** A field that a company leaves out, or sends as `null`, when it has nothing to say. */
export const maybe = <S extends Schema.Constraint>(schema: S) =>
  Schema.optional(Schema.NullOr(schema));

/** Reads the JSON of an answer. Anything else is the page of a proxy, or a new version. */
export const json =
  <S extends Schema.Constraint & { readonly DecodingServices: never }>(schema: S) =>
  (response: HttpClientResponse.HttpClientResponse): Effect.Effect<S["Type"], NoAnswer> =>
    Effect.mapError(HttpClientResponse.schemaBodyJson(schema)(response), strange);
