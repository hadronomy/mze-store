import * as Account from "~/account";
import * as Carrier from "~/carrier";
import * as Format from "~/format";
import * as Labels from "~/labels";

/** `numEnvio` in “DC_SP_WS_GrabacionEnviosRest” v03.12. All its examples have the digit of GS1. */
export const Number = Format.make({ serial: Format.digits(15), check: Format.gs1 });

/** `codUnico` in the same document: the barcode that the scanner reads, one for each box. */
export const Box = Format.make({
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
  account: {
    user: Account.text("User"),
    password: Account.secret("Password"),
    customer: Account.text("Customer code", { exactly: 5 }),
    sender: Account.text("Sender code", { exactly: 9 }),
  },
  from: "Ask for the web service. The team “Integración de Clientes” gives you these four.",
  services: [
    { code: "69", title: "Canarias Marítimo" },
    { code: "68", title: "Canarias Aéreo" },
    { code: "67", title: "Canarias Exprés" },
    { code: "26", title: "Islas Express" },
    { code: "66", title: "Baleares" },
    { code: "93", title: "ePaq 24" },
    { code: "63", title: "Paq 24" },
    { code: "62", title: "Paq 14" },
    { code: "61", title: "Paq 10" },
  ],
  labels: Labels.make({ papers: ["label", "a4-of-3", "a4-of-2"], cancels: false }),
});
