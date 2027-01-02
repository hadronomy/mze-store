import * as Carrier from "~/carrier";
import * as Format from "~/format";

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
});
