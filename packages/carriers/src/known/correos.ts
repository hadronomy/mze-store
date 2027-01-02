import { identity } from "effect";
import * as Account from "~/account";
import * as Carrier from "~/carrier";
import * as Format from "~/format";
import * as Labels from "~/labels";

/** The format of every post office in the world: `RR123456785ES`. */
const Postal = Format.make({
  service: Format.letters(2),
  serial: Format.digits(8),
  check: Format.s10,
  country: Format.letters(2),
});

/** “Anexo XI. Estructuras códigos envío” of the API `preregister`, version 1.3. */
const Bulto = {
  product: Format.signs(2),
  serial: Format.signs(13),
  box: Format.digits(2),
};

/** A box inside Spain: `PK10YS9800069340128108D`. Each box of a Parcel has a number of its own. */
export const Domestic = Format.make({ ...Bulto, to: Format.postalCode, check: Format.nif });

/** Andorra is `99XXX` and Portugal is `8XXXX`, so here the place is not a postal code. */
const Neighbour = Format.make({ ...Bulto, place: Format.digits(5), check: Format.nif });

export const Correos = Carrier.make("correos", {
  title: "Correos",
  number: Format.union(Postal, Format.to(Domestic, Domestic, identity), Neighbour),
  page: "https://www.correos.es/es/es/herramientas/localizador/envios/detalle?tracking-number=:number",
  account: {
    identityId: Account.text("CorreosID client ID"),
    identitySecret: Account.secret("CorreosID secret"),
    developerId: Account.text("Developers client ID"),
    developerSecret: Account.secret("Developers secret"),
    contract: Account.text("Contract number"),
    customer: Account.text("Client number"),
    labeller: Account.text("Labeller code", { exactly: 4 }),
  },
  from: "You make the first pair in CorreosID and the second in Correos Developers. Your commercial contact gives you the other three.",
  // “Anexo I. Tabla de productos” of the same API.
  services: [
    { code: "PAFXB", title: "Paq Estándar", upTo: { boxes: 10, grams: 40_000 } },
    { code: "PADXA", title: "Paq Premium", upTo: { boxes: 10, grams: 40_000 } },
    { code: "PAGXC", title: "Paq Ligero", upTo: { boxes: 1, grams: 2000 } },
    { code: "PAAXD", title: "Paq Azul", upTo: { boxes: 1, grams: 20_000 } },
    { code: "PAAZF", title: "Paq Today", upTo: { boxes: 10, grams: 5000 } },
  ],
  labels: Labels.make({ papers: ["label", "a4"], cancels: true }),
});
