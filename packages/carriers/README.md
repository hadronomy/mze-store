# `@mze-store/carriers`

Knows the companies that bring Parcels: their names, the shape of their numbers and the page where
they show one Parcel. It is only data and does not know Medusa, so the admin panel reads the same
code as the server.

```ts
import { Carriers, Correos, CorreosExpress } from "@mze-store/carriers";

CorreosExpress.link({ number: "3230000082990801", postalCode: "35500" });
// Option.some("https://s.correosexpress.com/c?n=3230000082990801")

const Known = Carriers.make(CorreosExpress, Correos);

Known.recognise("3230 0000 8299 0801");
// [{ carrier: "correos-express", number: "3230000082990801" }]
```

`recognise` takes what a person has: a number as the label prints it, or the whole link.

## Add a carrier

```ts
export const Gls = Carrier.make("gls", {
  title: "GLS",
  number: Number,
  page: "https://mygls.gls-spain.es/e/:number/:postalCode/es",
});
```

The compiler reads the names in `page`. A page needs `:number`, and the only other thing that a Parcel
knows is `:postalCode`. Any other name does not compile.

Most carriers do not publish the shape of their numbers. Then the shape here is generous, because a
number that we refuse by mistake stops a person who has the Parcel in their hands.

The design is in [ADR-0059](../../docs/adr/0059-a-carrier-is-a-declaration.md).
