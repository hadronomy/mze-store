import * as Account from "~/account";
import * as Carrier from "~/carrier";
import * as Format from "~/format";
import * as Labels from "~/labels";

/** `shipmentCode` in the answers of its API: 13 digits, and the day. */
const Shipment = Format.make({ serial: Format.digits(13), day: Format.day });

/** `ecb`, the barcode of one box. Its first digits are the Provinces that it goes between. */
const Box = Format.make({
  from: Format.province,
  into: Format.province,
  serial: Format.digits(10),
});

export const Seur = Carrier.make("seur", {
  title: "SEUR",
  // SEUR publishes neither of the two, so another length is possible.
  number: Format.union(Shipment, Box, Format.anyDigits(10, 21)),
  page: "https://www.seur.com/livetracking/?segOnlineIdentificador=:number",
  account: {
    clientId: Account.text("Client ID"),
    clientSecret: Account.secret("Client secret"),
    user: Account.text("User"),
    password: Account.secret("Password"),
    vat: Account.text("Tax ID of the contract"),
    customer: Account.text("Account number"),
  },
  from: "Your commercial contact at SEUR asks for an account of the API “Atlas”.",
  services: [
    { code: "17", title: "Marítimo" },
    { code: "31", title: "Entrega particular" },
    { code: "15", title: "SEUR 48" },
    { code: "13", title: "SEUR 72" },
    { code: "1", title: "SEUR 24" },
    { code: "9", title: "SEUR 13:30" },
    { code: "3", title: "SEUR 10" },
  ],
  labels: Labels.byHand,
});
