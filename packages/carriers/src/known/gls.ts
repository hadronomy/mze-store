import * as Account from "~/account";
import * as Carrier from "~/carrier";
import * as Format from "~/format";
import * as Labels from "~/labels";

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
  account: { key: Account.secret("Customer key") },
  from: "Your GLS office gives you one long key, the “UID de cliente”.",
  services: [
    { code: "96/18", title: "BusinessParcel" },
    { code: "37/18", title: "Economy" },
    { code: "20/10", title: "Carga marítima" },
    { code: "1/3", title: "Express 19:00" },
    { code: "1/2", title: "Express 14:00" },
    { code: "1/0", title: "Express 10:00" },
  ],
  labels: Labels.byHand,
});
