import { Effect, Schema } from "effect";
import { HttpClientRequest } from "effect/http";
import { Refused } from "~/connection";
import { CorreosExpress } from "~/known/correos-express";
import * as Ask from "./ask";

const HOST = "https://www.cexpr.es/wspsc";

/** “DC_SP_apiRestSeguimientoEnviosk8s” v01.03: it always answers with a code. */
const Followed = Schema.Struct({
  error: Schema.Union([Schema.Number, Schema.NumberFromString]),
  mensajeError: Schema.NullOr(Schema.String),
});

/** The codes for a customer code that is not right. 409 says only that the Parcel does not exist. */
const NOT_A_CUSTOMER = 408;

export const layer = CorreosExpress.toLayer(
  Effect.map(Ask.make, (ask) => ({ user, password, customer }) => ({
    check: HttpClientRequest.post(`${HOST}/apiRestSeguimientoEnviosk8s/json/seguimientoEnvio`).pipe(
      HttpClientRequest.basicAuth(user, password),
      HttpClientRequest.bodyJsonUnsafe({
        codigoCliente: customer,
        dato: "0000000000000000",
        idioma: "ES",
      }),
      ask,
      Effect.filterOrFail(
        ({ status }) => status !== 401 && status !== 403,
        () =>
          new Refused({
            said: "It does not know this user with this password.",
            about: ["user", "password"],
          }),
      ),
      Effect.flatMap(Ask.json(Followed)),
      Effect.filterOrFail(
        ({ error }) => error !== NOT_A_CUSTOMER,
        ({ mensajeError }) =>
          new Refused({
            said: mensajeError ?? "It does not know this customer.",
            about: ["customer"],
          }),
      ),
      Effect.asVoid,
    ),
  })),
);
