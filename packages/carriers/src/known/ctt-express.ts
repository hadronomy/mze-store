import { Schema } from "effect";
import * as Carrier from "~/carrier";

/** CTT Express does not publish the shape. */
const Number = Schema.String.check(Schema.isPattern(/^[A-Z0-9]{8,30}$/u)).pipe(
  Schema.brand("CttExpress.Number"),
);

export const CttExpress = Carrier.make("ctt-express", {
  title: "CTT Express",
  number: Number,
  page: "https://app.cttexpress.com/AreaClientes/Views/Destinatarios.aspx?s=:number",
});
