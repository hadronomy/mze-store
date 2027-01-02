import { identity } from "effect";
import * as Account from "~/account";
import * as Carrier from "~/carrier";
import * as Format from "~/format";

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
const Domestic = Format.make({ ...Bulto, to: Format.postalCode, check: Format.nif });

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
  services: [
    { code: "PAFXB", title: "Paq Estándar" },
    { code: "PADXA", title: "Paq Premium" },
    { code: "PAGXC", title: "Paq Ligero" },
    { code: "PAAXD", title: "Paq Azul" },
    { code: "PAAZF", title: "Paq Today" },
  ],
});
