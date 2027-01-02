import { Effect, Redacted, Schema } from "effect";
import { Refused } from "~/connection";
import { Mrw } from "~/known/mrw";
import * as Ask from "./ask";
import * as Soap from "./soap";

const Followed = {
  url: "https://trackingservice.mrw.es/TrackingService.svc/TrackingServices",
  namespace: "http://tempuri.org/",
  action: "http://tempuri.org/ITrackingService/GetEnvios",
  name: "GetEnvios",
  answer: Schema.Struct({
    GetEnviosResult: Schema.Struct({ MensajeSeguimiento: Schema.optional(Schema.String) }),
  }),
};

/** MRW has no code for it, only this sentence: “El usuario o password no son correctos.” */
const isNo = (message: string): boolean => /usuario|password/iu.test(message);

export const layer = Mrw.toLayer(
  Effect.map(Ask.make, (ask) => ({ user, password, franchise, customer }) => ({
    check: Soap.call(ask, Followed, [
      ["login", user],
      ["pass", Redacted.value(password)],
      ["codigoIdioma", "3082"],
      ["tipoFiltro", "0"],
      ["valorFiltroDesde", "000000000000"],
      ["valorFiltroHasta", "000000000000"],
      ["fechaDesde", ""],
      ["fechaHasta", ""],
      ["tipoInformacion", "0"],
      ["codigoAbonado", customer],
      ["codigoFranquicia", franchise],
    ]).pipe(
      Effect.filterOrFail(
        ({ GetEnviosResult: { MensajeSeguimiento = "" } }) => !isNo(MensajeSeguimiento),
        () =>
          new Refused({
            said: "It does not know this user with this password.",
            about: ["user", "password"],
          }),
      ),
      Effect.asVoid,
    ),
  })),
);
