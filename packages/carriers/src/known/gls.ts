import { Schema } from "effect";
import * as Carrier from "~/carrier";

/** GLS does not publish the shape. */
const Number = Schema.String.check(Schema.isPattern(/^[A-Z0-9]{8,20}$/u)).pipe(
  Schema.brand("Gls.Number"),
);

export const Gls = Carrier.make("gls", {
  title: "GLS",
  number: Number,
  page: "https://mygls.gls-spain.es/e/:number/:postalCode/es",
});
