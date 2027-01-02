import { Effect, Redacted, Schema } from "effect";
import { HttpClientRequest } from "effect/http";
import { Refused } from "~/connection";
import { CttExpress } from "~/known/ctt-express";
import * as Ask from "./ask";

const HOST = "https://api.cttexpress.com/integrations";

const Token = Schema.Struct({ access_token: Schema.NonEmptyString });

export const layer = CttExpress.toLayer(
  Effect.map(Ask.make, (ask) => (account) => ({
    check: Effect.gen(function* () {
      const answer = yield* HttpClientRequest.post(`${HOST}/oauth2/token`).pipe(
        HttpClientRequest.bodyUrlParams({
          grant_type: "client_credentials",
          client_id: account.clientId,
          client_secret: Redacted.value(account.clientSecret),
          scope: "urn:com:ctt-express:integration-clients:scopes:common/ALL",
        }),
        ask,
      );
      if (answer.status >= 400) {
        return yield* new Refused({
          said: "It does not know this client.",
          about: ["clientId", "clientSecret"],
        });
      }
      yield* Ask.json(Token)(answer);
    }),
  })),
);
