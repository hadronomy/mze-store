import * as Carrier from "~/carrier";
import * as Format from "~/format";

/** CTT Express does not publish it. Every public example starts like this. */
const Usual = Format.make({ start: Format.oneOf("0082800"), serial: Format.digits(15) });

export const CttExpress = Carrier.make("ctt-express", {
  title: "CTT Express",
  number: Format.union(Usual, Format.anySigns(8, 30)),
  page: "https://app.cttexpress.com/AreaClientes/Views/Destinatarios.aspx?s=:number",
});
