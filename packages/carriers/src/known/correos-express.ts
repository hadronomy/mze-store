import { Schema } from "effect";
import * as Carrier from "~/carrier";

/** From “DC_SP_WS_GrabacionEnviosRest” v03.12: `numEnvio` has 16 digits. */
const Number = Schema.String.check(Schema.isPattern(/^\d{16}$/u)).pipe(
  Schema.brand("CorreosExpress.Number"),
);

export const CorreosExpress = Carrier.make("correos-express", {
  title: "Correos Express",
  number: Number,
  page: "https://s.correosexpress.com/c?n=:number",
});
