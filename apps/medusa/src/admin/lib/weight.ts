const format = new Intl.NumberFormat([], { maximumFractionDigits: 3, useGrouping: false });

/** Kilograms, as the browser of the Operator writes them. */
export const formatKilos = (grams: number): string => format.format(grams / 1000);

/** The grams in a text like `1.4` or `1,4`. Nothing when it is no weight of a box. */
export function gramsIn(text: string): number | undefined {
  const [, kilos] = /^(\d{1,3}(?:[.,]\d{1,3})?)(?:\s?kg)?$/iu.exec(text.trim()) ?? [];
  const grams = Math.round(Number(kilos?.replace(",", ".")) * 1000);

  return grams >= 1 && grams <= 100_000 ? grams : undefined;
}
