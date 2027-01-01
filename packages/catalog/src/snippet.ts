import { wordsOf } from "./words";

/** What a search engine shows of a Product page. */
export interface Snippet {
  readonly title: string;
  /** Without one, a search engine takes a part of the page. */
  readonly text: string | undefined;
}

/** Google cuts a longer text, often in the middle of a word. */
const LONGEST_TEXT = 155;

const shortened = (text: string): string => {
  const line = text.trim().replaceAll(/\s+/gu, " ");
  if (line.length <= LONGEST_TEXT) {
    return line;
  }
  const start = line.slice(0, LONGEST_TEXT);
  const end = start.lastIndexOf(" ");

  return `${(end > 0 ? start.slice(0, end) : start).replace(/[\s,;:.–—-]+$/u, "")}…`;
};

/** The snippet of a Product for which nobody wrote one. */
export const automatic = ({
  title,
  supplierBrand,
  text,
}: {
  readonly title: string;
  readonly supplierBrand: string | undefined;
  readonly text: string | undefined;
}): Snippet => {
  const words = new Set(wordsOf(title));
  const isNamed =
    supplierBrand === undefined || wordsOf(supplierBrand).every((word) => words.has(word));

  return {
    title: isNamed ? title : `${title} · ${supplierBrand}`,
    text: text?.trim() ? shortened(text) : undefined,
  };
};
