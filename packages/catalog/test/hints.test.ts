import { describe, expect, it } from "@effect/vitest";
import { read } from "~/hints";
import { SupplierBrandId } from "~/information";

const brandOf = (name: string) => ({ id: SupplierBrandId.make(`sbrand_${name}`), name });
const BRANDS = ["Flor", "Flor de Sol", "Dr. Luna's", "Nube Tea", "Éclat"].map(brandOf);

describe("Hints", () => {
  it("reads everything that a name says", () => {
    expect(read("CREMA DE ROSAS DR LUNA'S 30ML", BRANDS)).toEqual({
      supplierBrand: brandOf("Dr. Luna's"),
      kind: "cosmetic",
      content: { amount: 30, unit: "ml" },
    });
  });

  it("says nothing about a name that says nothing", () => {
    expect(read("HYPERPLUS", BRANDS)).toEqual({});
  });

  it.each([
    ["CHAMPÚ FLOR DE SOL", "Flor de Sol"],
    ["CHAMPÚ FLOR", "Flor"],
    ["JABON ECLAT", "Éclat"],
    ["JABÓN FLORAL", undefined],
  ])("finds the Supplier Brand of “%s”", (name, brand) => {
    expect(read(name, BRANDS).supplierBrand?.name).toBe(brand);
  });

  it.each([
    ["SUPLEMENTO PARA LA PIEL", "supplement"],
    ["CREMA VITROCERÁMICA", "other"],
    ["CHAMPÚ ÁRBOL DEL TÉ", "cosmetic"],
    ["VELAS DE MIEL", "other"],
    ["MAGNESIO LOCIÓN CORPORAL", "cosmetic"],
    ["GINKGO 5000mg", "supplement"],
    ["INFUSIÓN DE JENGIBRE", "food"],
    ["ACEITE ESENCIAL DE LAVANDA", "cosmetic"],
  ])("reads the kind of “%s”", (name, kind) => {
    expect(read(name, BRANDS).kind).toBe(kind);
  });

  it("does not read a kind in the name of a Supplier Brand", () => {
    expect(read("LATA NUBE TEA", BRANDS).kind).toBeUndefined();
  });
});
