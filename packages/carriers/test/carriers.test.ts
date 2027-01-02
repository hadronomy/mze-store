import { describe, expect, expectTypeOf, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import * as Carrier from "~/carrier";
import * as Carriers from "~/carriers";
import { Correos, CorreosExpress, CttExpress, Gls, Mrw, Seur } from "~/known/index";

const Known = Carriers.make(CorreosExpress, Correos, Seur, Gls, Mrw, CttExpress);
const postalCode = "35500";
const some = Option.getOrUndefined;

describe("the page of a carrier", () => {
  it.each([
    [CorreosExpress, "3230000082990801", "https://s.correosexpress.com/c?n=3230000082990801"],
    [Gls, "61771000000123", "https://mygls.gls-spain.es/e/61771000000123/35500/es"],
    [
      Mrw,
      "021200000123",
      "https://www.mrw.es/seguimiento_envios/MRW_resultados_consultas.asp?modo=nacional&envio=021200000123",
    ],
    [
      Seur,
      "07280434535625",
      "https://www.seur.com/livetracking/?segOnlineIdentificador=07280434535625",
    ],
  ])("writes the link, and reads it again", (carrier, number, link) => {
    expect(some(carrier.link({ number, postalCode }))).toBe(link);
    expect(some(carrier.read(link))).toBe(number);
  });

  it("reads a link with more things in its query", () => {
    const link = "https://s.correosexpress.com/c?utm_source=email&n=3230000082990801";

    expect(some(CorreosExpress.read(link))).toBe("3230000082990801");
  });

  it("does not write a link for the number of somebody else", () => {
    expect(CorreosExpress.link({ number: "829908", postalCode })).toEqual(Option.none());
  });

  it("knows what it needs", () => {
    expectTypeOf<keyof typeof Gls.page.Type>().toEqualTypeOf<"number" | "postalCode">();
    expectTypeOf<keyof typeof Seur.page.Type>().toEqualTypeOf<"number">();

    const number = Schema.String;
    const title = "A";

    // @ts-expect-error No Parcel knows a “numbr”.
    Carrier.make("a", { title, number, page: "https://a.example/:numbr/:number" });
    // @ts-expect-error A page without the number shows nothing.
    Carrier.make("a", { title, number, page: "https://a.example/" });
  });
});

describe("a text that a person gives", () => {
  it("can be the number as the label prints it", () => {
    expect(some(CorreosExpress.read(" 3230 0000 8299 0801 "))).toBe("3230000082990801");
  });

  it("names one carrier when it is a link", () => {
    expect(Known.recognise("https://s.correosexpress.com/c?n=3230000082990801")).toEqual([
      { carrier: "correos-express", number: "3230000082990801" },
    ]);
  });

  it("names nobody when it is an Order number", () => {
    expect(Known.recognise("829 908")).toEqual([]);
  });

  it("has the check digit of the post offices", () => {
    expect(some(Correos.read("RR473124829ES"))).toBe("RR473124829ES");
    expect(Correos.read("RR473124828ES")).toEqual(Option.none());
  });
});

it("knows its carriers by name", () => {
  expect(Known.Id.literals).toEqual([
    "correos-express",
    "correos",
    "seur",
    "gls",
    "mrw",
    "ctt-express",
  ]);
  expectTypeOf<typeof Known.Id.Type>().toEqualTypeOf<
    "correos-express" | "correos" | "seur" | "gls" | "mrw" | "ctt-express"
  >();
});
