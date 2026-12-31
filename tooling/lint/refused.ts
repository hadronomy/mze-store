import { Effect, Schema } from "effect";
import type { Data } from "effect";

// @ts-expect-error This module does not exist. The rule reads only the name of the import.
import { makeShop } from "./shop"; // oxlint-disable-line anti-slop-effect/no-service-constructor-imports

export { makeShop };

/**
 * One wrong example for each rule that this repository adds. An unused disable
 * comment is an error, so lint fails here when a rule no longer finds its
 * example. Without this file, an update can turn a rule off and nobody knows.
 */

class NoShop extends Schema.TaggedError<NoShop>()("NoShop", { shop: Schema.String }) {}
type Shop = Data.TaggedEnum<{ Open: { readonly name: string }; Closed: { readonly name: string } }>;
declare const shop: Shop;
declare const island: string;
declare const find: Effect.Effect<string, NoShop | Schema.SchemaError>;

// oxlint-disable-next-line anti-slop/no-unknown-parameters
export const parameter = (value: unknown) => value !== undefined;
// oxlint-disable-next-line anti-slop/no-runtime-typeof
export const isText = (value: string | number) => typeof value === "string";
// oxlint-disable-next-line anti-slop/no-shape-in-symbol-names
export const shopShape = "square";
// oxlint-disable-next-line quality/no-object-parameters
export const wide = (value: object) => value;
// oxlint-disable-next-line quality/no-known-value-widening
export const widened: object = { name: "Teide" };

// oxlint-disable-next-line anti-slop-effect/no-manual-tag-comparison
export const isOpen = shop._tag === "Open";
// oxlint-disable-next-line anti-slop-effect/no-manual-tagged-construction
export const open: Shop = { _tag: "Open", name: "Anaga" };
export const recovered = Effect.catchIf(
  find,
  // oxlint-disable-next-line anti-slop-effect/no-manual-effect-error-tag
  (error) => error._tag === "NoShop" && error.shop === "Teide",
  () => Effect.succeed("Anaga"),
);
// oxlint-disable-next-line anti-slop-effect/prefer-effect-match
export const zone = island === "a" ? 1 : island === "b" ? 2 : 3;

export class OldHelp extends Schema.TaggedError<OldHelp>()("OldHelp", {}) {
  // oxlint-disable-next-line faults/typed-help
  get help() {
    return "Run `mze doctor`.";
  }
}
