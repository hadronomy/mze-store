import { describe, expect, it } from "vite-plus/test";
import { Result } from "effect";
import * as Roles from "~/roles";

interface Sketch {
  readonly name: string;
  /** One line for each Variant: its value for each attribute, in order. */
  readonly rows: ReadonlyArray<ReadonlyArray<string | undefined>>;
  readonly colors?: Readonly<Record<string, string>>;
}

/** The ID of an attribute is its name, and the ID of a value is “name=value”. */
const facts = (
  titles: ReadonlyArray<string>,
  { name, rows, colors = {} }: Sketch,
): Roles.Facts => ({
  name,
  attributes: titles.map((title, column) => ({
    id: title,
    name: title,
    values: [...new Set(rows.flatMap((row) => row[column] ?? []))].map((value) => ({
      id: `${title}=${value}`,
      name: value,
      ...(colors[value] === undefined ? null : { color: colors[value] }),
    })),
  })),
  variants: rows.map((row, index) => ({
    name: `Variant ${index}`,
    values: Object.fromEntries(
      titles.flatMap((title, column) =>
        row[column] === undefined ? [] : [[title, `${title}=${row[column]}`]],
      ),
    ),
  })),
});

const oil = facts(["Flor/Olor", "Flor/Formato"], {
  name: "Aceite esencial Flor",
  rows: [
    ["Limón", "Gotas"],
    ["Limón", "Spray"],
    ["Lavanda", "Gotas"],
  ],
});
const lipstick = facts(["Color", "Acabado"], {
  name: "Barra de labios",
  rows: [
    ["101 Rosa", "Mate"],
    ["102 Rojo", "Mate"],
    ["301 Coral", "Brillo"],
  ],
  colors: { "101 Rosa": "#e8a0b0", "102 Rojo": "#a01020", "301 Coral": "#f07050" },
});
const bottle = facts(["Tamaño", "Color", "Tipo"], {
  name: "Botella",
  rows: [
    ["600 ml", "Melón — Urbana 600 ml", "Urbana"],
    ["600 ml", "Azul", "Urbana"],
    ["350 ml", "Azul", "Deporte"],
  ],
});

const arranged = (all: Roles.Facts, roles: Roles.Roles = {}) =>
  Result.getOrThrow(Roles.arrange(all, roles));
const reasonOf = (all: Roles.Facts, roles: Roles.Roles = {}) =>
  Result.getOrThrow(Result.flip(Roles.arrange(all, roles)));

describe("Roles.arrange", () => {
  it("makes one Product where a Shopper chooses everything, when nobody decided", () => {
    expect(arranged(oil)).toMatchObject([
      {
        key: "",
        names: [],
        choices: [
          { title: "Olor", values: ["Limón", "Lavanda"], selector: { look: "buttons" } },
          { title: "Formato", values: ["Gotas", "Spray"] },
        ],
        variants: [
          { index: 0, choice: { Olor: "Limón", Formato: "Gotas" } },
          { index: 1, choice: { Olor: "Limón", Formato: "Spray" } },
          { index: 2, choice: { Olor: "Lavanda", Formato: "Gotas" } },
        ],
      },
    ]);
  });

  it("gives each value its own Product, with only the choices that remain there", () => {
    expect(arranged(oil, { "Flor/Olor": { role: "own" } })).toMatchObject([
      {
        key: "Flor/Olor=Limón",
        names: ["Limón"],
        choices: [{ title: "Formato", values: ["Gotas", "Spray"] }],
        variants: [{ index: 0 }, { index: 1 }],
      },
      {
        key: "Flor/Olor=Lavanda",
        names: ["Lavanda"],
        choices: [{ title: "Formato", values: ["Gotas"] }],
        variants: [{ index: 2, choice: { Formato: "Gotas" } }],
      },
    ]);
  });

  it("sorts the values of a choice under a heading, and shows their colours", () => {
    expect(arranged(lipstick, { Acabado: { role: "heading" } })).toMatchObject([
      {
        choices: [
          {
            title: "Color",
            selector: {
              look: "colours",
              colors: { "101 Rosa": "#e8a0b0" },
              headings: { "101 Rosa": "Mate", "102 Rojo": "Mate", "301 Coral": "Brillo" },
            },
          },
        ],
        variants: [{ choice: { Color: "101 Rosa" } }, {}, {}],
      },
    ]);
  });

  it("refuses a heading that no choice decides", () => {
    expect(reasonOf(oil, { "Flor/Formato": { role: "heading" } })).toBe(
      "“Formato” cannot be a heading, because no choice decides it. Make it a choice.",
    );
    expect(Roles.canBeHeading(lipstick, {}, lipstick.attributes[1]!)).toBe(true);
    expect(Roles.canBeHeading(oil, {}, oil.attributes[1]!)).toBe(false);
  });

  it("keeps the look that an Operator chose", () => {
    const [product] = arranged(lipstick, { Color: { role: "choice", look: "list" } });
    expect(product?.choices[0]?.selector.look).toBe("list");
  });

  it("does not say twice what another choice says already", () => {
    const [product] = arranged(bottle);
    expect(product?.choices[1]).toMatchObject({ title: "Color", values: ["Melón", "Azul"] });
  });

  it("keeps the whole names when the short ones are the same", () => {
    const twins = facts(["Color", "Tipo"], {
      name: "Botella",
      rows: [
        ["Azul — Urbana", "Urbana"],
        ["Azul", "Urbana"],
      ],
    });
    expect(arranged(twins)[0]?.choices[0]?.values).toEqual(["Azul — Urbana", "Azul"]);
  });

  it("uses the whole name of two attributes that end the same", () => {
    const both = facts(["Flor/Olor", "Sol/Olor"], { name: "Vela", rows: [["Rosa", "Té"]] });
    expect(arranged(both)[0]?.choices.map(({ title }) => title)).toEqual(["Flor/Olor", "Sol/Olor"]);
  });

  it("says what to correct in Odoo", () => {
    const of = (titles: ReadonlyArray<string>, ...rows: Sketch["rows"]) =>
      reasonOf(facts(titles, { name: "Jabón", rows }));

    expect(of([], [], [])).toBe(
      "Nothing tells its 2 Variants apart. Archive the extra ones in Odoo.",
    );
    expect(of(["Olor"], ["Rosa"], ["Rosa"])).toBe(
      "2 Variants are all “Rosa”. Archive the extra ones in Odoo.",
    );
    expect(of(["Olor"], ["Rosa"], [undefined])).toBe(
      "The Variant “Variant 1” has no value for “Olor”. Complete it in Odoo.",
    );
  });
});

describe("Roles.suggest", () => {
  it("gives different goods their own Products", () => {
    const supplement = facts(["Sol/Suplementos"], {
      name: "SUPLEMENTO ALIMENTICIO SOL",
      rows: [["Zinc"], ["Magnesio"]],
    });
    expect(Roles.suggest(supplement)).toEqual({ "Sol/Suplementos": { role: "own" } });
    expect(Roles.suggest(oil)).toEqual({ "Flor/Olor": { role: "own" } });
  });

  it("makes a heading of what a choice decides", () => {
    expect(Roles.suggest(lipstick)).toEqual({ Acabado: { role: "heading" } });
  });

  it("leaves a size and a scent as a choice", () => {
    const soap = facts(["Aroma", "Tamaño"], {
      name: "Jabón",
      rows: [
        ["Rosa", "100 g"],
        ["Té", "100 g"],
        ["Rosa", "250 g"],
      ],
    });
    expect(Roles.suggest(soap)).toEqual({});
  });
});
