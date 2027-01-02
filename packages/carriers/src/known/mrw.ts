import * as Carrier from "~/carrier";
import * as Format from "~/format";

export const Mrw = Carrier.make("mrw", {
  title: "MRW",
  // MRW does not publish it, and we know too few examples to see a pattern.
  number: Format.anySigns(10, 14),
  page: "https://www.mrw.es/seguimiento_envios/MRW_resultados_consultas.asp?modo=nacional&envio=:number",
});
