import { validate } from "stdnum/es/nif";

/**
 * Reads the tax ID of a person or a company in Spain, as they write it: a DNI,
 * NIE, or CIF. The answer has no spaces or dashes, such as `12345678Z`, and is
 * `undefined` when the control letter is wrong.
 */
export const readTaxId = (text: string): string | undefined => {
  const result = validate(text);

  return result.isValid ? result.compact : undefined;
};
