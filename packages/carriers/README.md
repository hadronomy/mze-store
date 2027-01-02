# `@mze-store/carriers`

Knows the companies that bring Parcels: their names, the format of their numbers and the page where
they show one Parcel. It is only data and does not know Medusa, so the admin panel reads the same
code as the server.

```ts
import { Carriers, CorreosExpress, Gls } from "@mze-store/carriers";

CorreosExpress.link({ number: "3230000082990800", postalCode: "35500" });
// Option.some("https://s.correosexpress.com/c?n=3230000082990800")

const Known = Carriers.make(CorreosExpress, Gls);

Known.recognise("3230 0000 8299 0800");
// { _tag: "Sure", because: "number", found: [{ carrier: "correos-express", … }, { carrier: "gls", … }] }
```

`recognise` takes what a person has: a number as the label prints it, the barcode of a box, or the
whole link.

## Who wrote a number

A `Format` is a set of texts, and it knows how many texts it has. A fit in a small set proves more than
a fit in a large one. That is the whole rule, and nobody gives points to a pattern.

The barcode of a box can say more than the number. Correos and Correos Express print the postal
code of the address on it, so the packing table can find the sticker of another box.

| Answer    | When                                                                          |
| --------- | ----------------------------------------------------------------------------- |
| `Sure`    | One Carrier has nine tenths of the proof, from the number or from the habit   |
| `Almost`  | A number has the format of a Carrier, and its check sign is wrong             |
| `Open`    | It fits only Carriers that do not publish a format, and the shop uses several |
| `Unknown` | It fits nobody                                                                |

`recognise` also takes how many Parcels the shop sent with each Carrier. That habit decides between
Carriers that fit equally well. It does not win against a number with a format.

## Add a carrier

```ts
const Number = Format.make({
  start: Format.oneOf("61"),
  office: Format.digits(3),
  serial: Format.digits(9),
});

export const Gls = Carrier.make("gls", {
  title: "GLS",
  number: Format.union(Number, Format.anySigns(8, 20)),
  page: "https://mygls.gls-spain.es/e/:number/:postalCode/es",
});
```

The compiler reads the names in `page`. A page needs `:number`, and the only other thing that a Parcel
knows is `:postalCode`. Any other name does not compile.

Most carriers do not publish the format of their numbers. Then add `anySigns` or `anyDigits` with a
generous length, because a number that we refuse by mistake stops a person who has the box in their
hands.

The design is in [ADR-0059](../../docs/adr/0059-a-carrier-is-a-declaration.md).
