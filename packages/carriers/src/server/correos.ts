import { Effect, Redacted, Schema } from "effect";
import { HttpClientRequest } from "effect/http";
import { Refused } from "~/connection";
import { Correos } from "~/known/correos";
import * as Ask from "./ask";

const TOKEN = "https://apioauthcid.correos.es/Api/Authorize/Token";
const FOLLOW = "https://api1.correos.es/support/trackpub/api/v2/search";

/** What CorreosID calls the API that follows Parcels. A token is for one API. */
const TO_FOLLOW = "TPB";

/** It has the format of a number and belongs to nobody. */
const NOBODY = "PK00009800000000135500L";

const Token = Schema.Struct({ idToken: Schema.NonEmptyString });

const IDENTITY = ["identityId", "identitySecret"];
const DEVELOPER = ["developerId", "developerSecret"];

/** What the answer of CorreosID means. The two that start with 20 look like a yes, and are not. */
const no = (status: number): string | undefined => {
  switch (status) {
    case 203:
      return "CorreosID knows this pair, and Correos did not activate it yet. Ask your commercial contact.";
    case 206:
      return "You have terms to sign in CorreosID first.";
    case 400:
    case 401:
    case 403:
      return "CorreosID does not know this pair.";
    default:
      return undefined;
  }
};

export const layer = Correos.toLayer(
  Effect.map(Ask.make, (ask) => (account) => ({
    check: Effect.gen(function* () {
      const asked = yield* HttpClientRequest.post(TOKEN).pipe(
        HttpClientRequest.setHeader("Accept-Language", "es-ES"),
        HttpClientRequest.bodyUrlParams({
          grant_type: "client_credentials",
          client_id: account.identityId,
          client_secret: Redacted.value(account.identitySecret),
          scope: TO_FOLLOW,
        }),
        ask,
      );
      const said = no(asked.status);
      if (said !== undefined) {
        return yield* new Refused({ said, about: IDENTITY });
      }
      const { idToken } = yield* Ask.json(Token)(asked);
      // 404 is the good answer: Correos let us in, and nobody has this Parcel.
      const { status } = yield* HttpClientRequest.get(`${FOLLOW}/${NOBODY}`).pipe(
        HttpClientRequest.bearerToken(idToken),
        HttpClientRequest.setHeaders({
          client_id: account.developerId,
          client_secret: Redacted.value(account.developerSecret),
        }),
        ask,
      );
      if (status === 401 || status === 403) {
        return yield* new Refused({
          said: "Correos Developers does not know this pair, or the pair cannot use the API “trackpub”.",
          about: DEVELOPER,
        });
      }
    }),
  })),
);
