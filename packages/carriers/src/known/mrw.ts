import { Schema } from "effect";
import * as Carrier from "~/carrier";

/** MRW does not publish the shape. */
const Number = Schema.String.check(Schema.isPattern(/^[A-Z0-9]{10,14}$/u)).pipe(
  Schema.brand("Mrw.Number"),
);

export const Mrw = Carrier.make("mrw", {
  title: "MRW",
  number: Number,
  page: "https://www.mrw.es/seguimiento_envios/MRW_resultados_consultas.asp?modo=nacional&envio=:number",
});
