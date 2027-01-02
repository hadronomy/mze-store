import { Schema } from "effect";

/** A Spanish postal code. Some carriers ask for it beside the number. */
export const PostalCode = Schema.String.check(Schema.isPattern(/^\d{5}$/u)).pipe(
  Schema.brand("PostalCode"),
);
export type PostalCode = typeof PostalCode.Type;
