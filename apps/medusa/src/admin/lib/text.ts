/** To compare what people type: “Hüsch” is found by “husch”. */
export const bare = (text: string): string =>
  text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();
