import { Schema } from "effect";
import * as Carrier from "~/carrier";

const WEIGHTS = [8, 6, 4, 2, 3, 5, 9, 7];

/** The check digit of S10, the shape that all post offices share: `RR123456785ES`. */
const hasCheckDigit = (number: string): boolean => {
  const digits = Array.from(number.slice(2, 11), globalThis.Number);
  const sum = WEIGHTS.reduce((total, weight, index) => total + weight * (digits[index] ?? 0), 0);
  const check = 11 - (sum % 11);

  return digits[8] === (check === 10 ? 0 : check === 11 ? 5 : check);
};

/** Letters and digits: 23 for a parcel of Spain, 13 with the shape of all post offices. */
const Number = Schema.String.check(
  Schema.isPattern(/^(?:[A-Z]{2}[A-Z0-9]{21}|[A-Z]{2}\d{9}[A-Z]{2})$/u),
  Schema.makeFilter(
    (number) => number.length !== 13 || hasCheckDigit(number) || "a number with its check digit",
  ),
).pipe(Schema.brand("Correos.Number"));

export const Correos = Carrier.make("correos", {
  title: "Correos",
  number: Number,
  page: "https://www.correos.es/es/es/herramientas/localizador/envios/detalle?tracking-number=:number",
});
