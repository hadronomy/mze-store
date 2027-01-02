import * as Account from "~/account";
import * as Carrier from "~/carrier";
import * as Format from "~/format";
import * as Labels from "~/labels";

export const Mrw = Carrier.make("mrw", {
  title: "MRW",
  // MRW does not publish it, and we know too few examples to see a pattern.
  number: Format.anySigns(10, 14),
  page: "https://www.mrw.es/seguimiento_envios/MRW_resultados_consultas.asp?modo=nacional&envio=:number",
  account: {
    user: Account.text("User"),
    password: Account.secret("Password"),
    franchise: Account.text("Franchise code"),
    customer: Account.text("Subscriber code"),
  },
  from: "Your MRW franchise gives you these four for its web service, “SAGEC”.",
  services: [
    { code: "0800", title: "Ecommerce" },
    { code: "0385", title: "Marítimo Canarias" },
    { code: "0390", title: "Marítimo Interinsular" },
    { code: "0350", title: "Económico Interinsular" },
    { code: "0370", title: "Marítimo Baleares" },
    { code: "0300", title: "Económico" },
    { code: "0200", title: "Urgente 19" },
    { code: "0110", title: "Urgente 14" },
    { code: "0000", title: "Urgente 10" },
  ],
  labels: Labels.byHand,
});
