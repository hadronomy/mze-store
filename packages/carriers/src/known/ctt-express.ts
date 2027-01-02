import * as Account from "~/account";
import * as Carrier from "~/carrier";
import * as Format from "~/format";
import * as Labels from "~/labels";

/** CTT Express does not publish it. Every public example starts like this. */
const Usual = Format.make({ start: Format.oneOf("0082800"), serial: Format.digits(15) });

export const CttExpress = Carrier.make("ctt-express", {
  title: "CTT Express",
  number: Format.union(Usual, Format.anySigns(8, 30)),
  page: "https://app.cttexpress.com/AreaClientes/Views/Destinatarios.aspx?s=:number",
  account: {
    clientId: Account.text("Client ID"),
    clientSecret: Account.secret("Client secret"),
    centre: Account.text("Client centre code"),
  },
  from: "Your commercial contact at CTT Express gives you these three for its API.",
  services: [
    { code: "48M", title: "48 Canarias Marítimo" },
    { code: "19A", title: "Canarias E-commerce" },
    { code: "48E", title: "48 E-commerce" },
    { code: "19E", title: "19 E-commerce" },
    { code: "48H", title: "48 horas" },
    { code: "19H", title: "19 horas" },
    { code: "13H", title: "13 horas" },
    { code: "10H", title: "10 horas" },
  ],
  labels: Labels.byHand,
});
