import {
  Array,
  Effect,
  Option,
  Predicate,
  Record,
  Schema,
  SchemaIssue,
  SchemaTransformation,
} from "effect";
import { Url, UrlParams } from "effect/http";

/** The names that an address has: `"https://a.es/e/:number/:postalCode"` has `"number" | "postalCode"`. */
export type Names<Address extends string> = Address extends `${string}://${infer Rest}`
  ? NamesIn<Rest>
  : never;

type NamesIn<Text extends string> = Text extends `${string}:${infer Tail}`
  ? UntilMark<Tail> | NamesIn<Tail>
  : never;

type UntilMark<Text extends string> = Text extends `${infer Head}${"/" | "?" | "&" | "#"}${string}`
  ? UntilMark<Head>
  : Text;

/** An address that compiles only with `:number` in it, and with no name outside `Known`. */
export type Address<Text extends string, Known extends string> =
  "number" extends Names<Text>
    ? [Names<Text>] extends [Known]
      ? Text
      : { readonly "unknown name": Exclude<Names<Text>, Known> }
    : { readonly "missing name": "number" };

/** One thing that an address can have, which is always a text there. */
export type Part = Schema.Codec<string, string>;

type Parts = Record.ReadonlyRecord<string, Part>;

type Raw = Record.ReadonlyRecord<string, string>;

const NAME = /:(\w+)/gu;
const ONE_NAME = /^:(\w+)$/u;

const fill = (text: string, raw: Raw): string =>
  text.replaceAll(NAME, (_, name: string) => encodeURIComponent(raw[name] ?? ""));

/**
 * The page where a carrier shows one Parcel. `encode` writes its link, and `decode` reads a link
 * that somebody pasted, also with other things in its query.
 *
 * @example
 * ```ts
 * const page = Page.make("https://s.correosexpress.com/c?n=:number", { number: Number });
 *
 * Schema.encodeSync(page)({ number }); // "https://s.correosexpress.com/c?n=3230000082990801"
 * ```
 */
export const make = <const Text extends string, const Known extends Parts>(
  text: Address<Text, keyof Known & string> & Text,
  known: Known,
) => {
  const address = new URL(text);
  const path = new URLPattern({ hostname: address.hostname, pathname: address.pathname });
  const query = Array.fromIterable(address.searchParams);
  const names = new Set(
    Array.fromIterable(text.slice(address.origin.length).matchAll(NAME)).map(([, name]) => name),
  );
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.fromEntries` forgets the keys, and `Address` has checked the names.
  const parts = Object.fromEntries(
    Object.entries(known).filter(([name]) => names.has(name)),
  ) as Pick<Known, Names<Text> & keyof Known>;

  const asked = (url: URL): Raw =>
    Object.fromEntries(
      query.flatMap(([key, value]) => {
        const name = ONE_NAME.exec(value)?.[1];
        const given = UrlParams.getFirst(Url.urlParams(url), key);

        return name !== undefined && Option.isSome(given) ? [[name, String(given.value)]] : [];
      }),
    );

  return Schema.URLFromString.pipe(
    Schema.decodeTo(
      Schema.Struct(parts),
      SchemaTransformation.transformEffect({
        decode: (url: URL, options) => {
          const found = path.exec({ hostname: url.hostname, pathname: url.pathname });

          return found
            ? Effect.succeed({
                ...Record.filter(found.pathname.groups, Predicate.isNotUndefined),
                ...asked(url),
              })
            : Effect.fail(
                new SchemaIssue.InvalidValue(
                  { expected: `a page of ${address.hostname}` },
                  url.href,
                  options,
                ),
              );
        },
        encode: (raw: Raw) =>
          Effect.succeed(
            Url.setUrlParams(
              Url.setPathname(address, fill(address.pathname, raw)),
              UrlParams.fromInput(
                query.map(([key, value]): readonly [string, string] => [
                  key,
                  raw[ONE_NAME.exec(value)?.[1] ?? ""] ?? value,
                ]),
              ),
            ),
          ),
      }),
    ),
  );
};
