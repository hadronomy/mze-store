import * as Carrier from "~/carrier";
import * as Format from "~/format";

/** The format of every post office in the world: `RR123456785ES`. */
const Postal = Format.make({
  service: Format.letters(2),
  serial: Format.digits(8),
  check: Format.s10,
  country: Format.letters(2),
});

/** A parcel inside Spain: `PQ` and 21 more signs. Correos does not say how it makes the last one. */
const Domestic = Format.make({ product: Format.letters(2), rest: Format.signs(21) });

export const Correos = Carrier.make("correos", {
  title: "Correos",
  number: Format.union(Postal, Domestic),
  page: "https://www.correos.es/es/es/herramientas/localizador/envios/detalle?tracking-number=:number",
});
