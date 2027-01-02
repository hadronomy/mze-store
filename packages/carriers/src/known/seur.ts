import { Schema } from "effect";
import * as Carrier from "~/carrier";

/** SEUR does not publish the shape. Its API answers with 14 digits for a box and 21 for a Parcel. */
const Number = Schema.String.check(Schema.isPattern(/^\d{10,21}$/u)).pipe(
  Schema.brand("Seur.Number"),
);

export const Seur = Carrier.make("seur", {
  title: "SEUR",
  number: Number,
  page: "https://www.seur.com/livetracking/?segOnlineIdentificador=:number",
});
