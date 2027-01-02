/** Plain words, without accents and plurals: “Suplementos” and “SUPLEMENTO” are one. */
export const wordsOf = (text: string): ReadonlyArray<string> =>
  text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^\p{Letter}\p{Number}]+/u)
    .flatMap((word) => word.replace(/s$/u, "") || []);
