import * as Carrier from "~/carrier";
import * as Format from "~/format";

/** `numEnvio` in “DC_SP_WS_GrabacionEnviosRest” v03.12. All its examples have the digit of GS1. */
const Number = Format.make({ serial: Format.digits(15), check: Format.gs1 });

/** `codUnico` in the same document: the barcode that the scanner reads, one for each box. */
const Box = Format.make({
  serial: Format.digits(15),
  box: Format.digits(2),
  to: Format.postalCode,
  check: Format.gs1,
});

export const CorreosExpress = Carrier.make("correos-express", {
  title: "Correos Express",
  number: Number,
  also: [Format.to(Box, Number, ({ serial }) => ({ serial }))],
  page: "https://s.correosexpress.com/c?n=:number",
});
