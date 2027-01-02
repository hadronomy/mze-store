import * as Carrier from "~/carrier";
import * as Format from "~/format";

/** GLS Spain does not publish it. In the public examples 61 comes first, and then the office. */
const Usual = Format.make({
  country: Format.oneOf("61"),
  office: Format.digits(3),
  serial: Format.digits(9),
});

export const Gls = Carrier.make("gls", {
  title: "GLS",
  number: Format.union(Usual, Format.anySigns(8, 20)),
  page: "https://mygls.gls-spain.es/e/:number/:postalCode/es",
});
