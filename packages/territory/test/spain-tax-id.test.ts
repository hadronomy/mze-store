import { expect, it } from "vite-plus/test";
import { readTaxId } from "~/spain-tax-id";

it.each([
  ["12345678Z", "12345678Z"],
  [" 12.345.678-z ", "12345678Z"],
  ["ES12345678Z", "12345678Z"],
  ["X1234567L", "X1234567L"],
  ["B58378431", "B58378431"],
  ["12345678A", undefined],
  ["B58378432", undefined],
  ["1234", undefined],
  ["", undefined],
])("reads the tax ID %j as %j", (text, taxId) => {
  expect(readTaxId(text)).toBe(taxId);
});
