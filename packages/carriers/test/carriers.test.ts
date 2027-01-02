import { describe, expect, expectTypeOf, it } from "@effect/vitest";
import { Option, Result } from "effect";
import * as Carrier from "~/carrier";
import * as Carriers from "~/carriers";
import { Correos, CorreosExpress, CttExpress, Gls, Mrw, Seur } from "~/known/index";
import * as Format from "~/format";

const Known = Carriers.make(CorreosExpress, Correos, Seur, Gls, Mrw, CttExpress);
const postalCode = "35500";
const some = Option.getOrUndefined;

/** The number that a carrier reads in a text. */
const numberIn = (carrier: Carrier.AnyCarrier, text: string) =>
  Result.getOrUndefined(carrier.read(text))?.number;

describe("the page of a carrier", () => {
  it.each([
    [CorreosExpress, "3230000082990800", "https://s.correosexpress.com/c?n=3230000082990800"],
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
    expect(numberIn(carrier, link)).toBe(number);
  });

  it("reads a link with more things in its query", () => {
    const link = "https://s.correosexpress.com/c?utm_source=email&n=3230000082990800";

    expect(numberIn(CorreosExpress, link)).toBe("3230000082990800");
  });

  it("does not write a link for the number of somebody else", () => {
    expect(CorreosExpress.link({ number: "829908", postalCode })).toEqual(Option.none());
  });

  it("knows what it needs", () => {
    expectTypeOf<keyof typeof Gls.page.Type>().toEqualTypeOf<"number" | "postalCode">();
    expectTypeOf<keyof typeof Seur.page.Type>().toEqualTypeOf<"number">();

    const number = Format.anyDigits(8, 8);
    const title = "A";

    // @ts-expect-error No Parcel knows a “numbr”.
    Carrier.make("a", { title, number, page: "https://a.example/:numbr/:number" });
    // @ts-expect-error A page without the number shows nothing.
    Carrier.make("a", { title, number, page: "https://a.example/" });
  });
});

describe("a text that a person gives", () => {
  it("can be the number as the label prints it", () => {
    expect(numberIn(CorreosExpress, " 3230 0000 8299 0800 ")).toBe("3230000082990800");
  });

  it("has the check digit of the post offices", () => {
    expect(numberIn(Correos, "RR473124829ES")).toBe("RR473124829ES");
    expect(Correos.read("RR473124828ES")).toEqual(Result.fail("check"));
  });

  it("has the check letter of Correos", () => {
    expect(Correos.read("PK10YS9800069340128108X")).toEqual(Result.fail("check"));
  });

  it("is a barcode that says the box and where it goes", () => {
    expect(Correos.read("PK10YS9800069340128108D")).toMatchObject(
      Result.succeed({ number: "PK10YS9800069340128108D", box: "01", to: "28108" }),
    );
    expect(CorreosExpress.read("63300020012389801280107")).toMatchObject(
      Result.succeed({ number: "6330002001238987", box: "01", to: "28010" }),
    );
  });
});

describe("who wrote it", () => {
  const first = (text: string, used?: Carriers.Used<typeof Known.Id.Type>) => {
    const reading = Known.recognise(text, used);

    return [reading._tag, reading.found[0]?.carrier];
  };

  it.each([
    // From the documents of Correos Express.
    ["6330002001238987", "correos-express"],
    ["9330007598430074", "correos-express"],
    ["63300020012389801280107", "correos-express"],
    // From the documents of SEUR.
    ["07280434535625", "seur"],
    ["028111000201420270102", "seur"],
    ["61771000000123", "gls"],
    ["0082800000000000000123", "ctt-express"],
    // Two from the documents of Correos, and one to Portugal.
    ["PK10YS9800069340128108D", "correos"],
    ["PQ00015500000130228037P", "correos"],
    ["PQ10YS9800069340181000M", "correos"],
    ["https://s.correosexpress.com/c?n=3230000082990800", "correos-express"],
  ])("is sure of %s, also in a shop that only sends with MRW", (text, carrier) => {
    expect(first(text)).toEqual(["Sure", carrier]);
    expect(first(text, { mrw: 5000 })).toEqual(["Sure", carrier]);
  });

  it("asks when nothing says who it is", () => {
    const reading = Known.recognise("86387468743");

    expect(reading._tag).toBe("Open");
    expect(reading.found.map(({ carrier }) => carrier)).toEqual([
      "seur",
      "gls",
      "mrw",
      "ctt-express",
    ]);
  });

  it("also asks when only one of them can have written it", () => {
    const text = "63300020012389803560009";

    expect(Known.recognise(text)).toMatchObject({
      _tag: "Open",
      found: [{ carrier: "ctt-express" }],
    });
    expect(first(text, { "ctt-express": 40 })).toEqual(["Sure", "ctt-express"]);
  });

  it("learns from what the shop sends", () => {
    expect(first("86387468743", { gls: 3 })).toEqual(["Open", "gls"]);
    expect(Known.recognise("86387468743", { gls: 40 })).toMatchObject({
      _tag: "Sure",
      because: "habit",
      found: [{ carrier: "gls" }, {}, {}, {}],
    });
  });

  it("says when one sign is wrong, and who else it can be", () => {
    const reading = Known.recognise("6330002001238978", { gls: 40 });

    expect(reading).toMatchObject({ _tag: "Almost", carrier: "correos-express" });
    expect(reading.found[0]?.carrier).toBe("gls");
  });

  it("names nobody when it is an Order number", () => {
    expect(Known.recognise("829 908")).toEqual({ _tag: "Unknown", found: [] });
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
