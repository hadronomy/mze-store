import { Effect, Redacted, Schema } from "effect";
import { Refused } from "~/connection";
import { Gls } from "~/known/gls";
import * as Ask from "./ask";
import * as Soap from "./soap";

/** The list of the fixed pouches of a customer. It is the one question that says who it does not know. */
const Pouches = {
  url: "https://wsclientes.asmred.com/b2b.asmx",
  namespace: "http://www.asmred.com/",
  action: "http://www.asmred.com/GetMaestroValijas",
  name: "GetMaestroValijas",
  answer: Schema.Struct({
    GetMaestroValijasResult: Schema.Struct({
      Codigo: Schema.NumberFromString,
      Descripcion: Schema.optional(Schema.String),
    }),
  }),
};

const NOT_A_CUSTOMER = -2;

export const layer = Gls.toLayer(
  Effect.map(Ask.make, (ask) => ({ key }) => ({
    check: Soap.call(ask, Pouches, [["uidCliente", Redacted.value(key)]]).pipe(
      Effect.filterOrFail(
        ({ GetMaestroValijasResult: { Codigo } }) => Codigo !== NOT_A_CUSTOMER,
        () =>
          new Refused({ said: "It does not know this key, or the key is closed.", about: ["key"] }),
      ),
      Effect.asVoid,
    ),
  })),
);
