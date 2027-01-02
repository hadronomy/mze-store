import { Effect, Redacted, Schema } from "effect";
import { HttpClientRequest } from "effect/http";
import { Refused } from "~/connection";
import { Seur } from "~/known/seur";
import * as Ask from "./ask";

const HOST = "https://servicios.api.seur.io";

const Token = Schema.Struct({ access_token: Schema.NonEmptyString });
const Denied = Schema.Struct({ error: Schema.String });

/** OAuth 2.0 has one name for a wrong application, and another for a wrong person. */
const about = (error: string): ReadonlyArray<string> =>
  error === "invalid_client" ? ["clientId", "clientSecret"] : ["user", "password"];

export const layer = Seur.toLayer(
  Effect.map(Ask.make, (ask) => (account) => ({
    check: Effect.gen(function* () {
      const answer = yield* HttpClientRequest.post(`${HOST}/pic_token`).pipe(
        HttpClientRequest.bodyUrlParams({
          grant_type: "password",
          client_id: account.clientId,
          client_secret: Redacted.value(account.clientSecret),
          username: account.user,
          password: Redacted.value(account.password),
        }),
        ask,
      );
      if (answer.status >= 400) {
        const { error } = yield* Ask.json(Denied)(answer);

        return yield* new Refused({
          said:
            error === "invalid_client"
              ? "It does not know this client."
              : "It does not know this user with this password.",
          about: about(error),
        });
      }
      yield* Ask.json(Token)(answer);
    }),
  })),
);
