import {
  Data,
  Effect,
  Equal,
  HashMap,
  Option,
  Predicate,
  Record,
  Ref,
  Result,
  Schema,
} from "effect";
import type { Differ } from "effect";

type Text = Schema.Codec<string, string>;

/** Finds the record. Each record has one, and it never changes. */
export type Key<S extends Text> = S & { readonly "~relation": "key"; readonly Rebuild: Key<S> };
export const Key = <S extends Text>(schema: S): Key<S> =>
  // The mark lives in an annotation, which the type of a schema does not show.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  schema.annotateKey({ [Role]: "key" }) as never;

/**
 * At most one record has each value.
 *
 * The field is optional, because a record must be able to release its value
 * before another record claims it.
 */
export interface Unique<S extends Text> extends Schema.optionalKey<S> {
  readonly "~relation": "unique";
  readonly Rebuild: Unique<S>;
}
export const Unique = <S extends Text>(schema: S): Unique<S> =>
  // The mark lives in an annotation, which the type of a schema does not show.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  Schema.optionalKey(schema).annotateKey({ [Role]: "unique" }) as never;

const Role = "@mze-store/catalog/Relation/Role";

type Marked<F, Role> = {
  [N in keyof F]: F[N] extends { readonly "~relation": Role } ? N : never;
}[keyof F];

/**
 * A schema of records.
 *
 * As a set, it is a function from keys to records. A required field is total
 * over the records, an optional field is partial, and a unique field is
 * one-to-one.
 */
export type Model = Schema.Struct<Schema.Struct.Fields>;
export type Models = Readonly<Record<string, Model>>;
export type KeyOf<M extends Model> = M["Type"][Marked<M["fields"], "key">];
export type UniqueOf<M extends Model> = Marked<M["fields"], "unique">;

/** What happens to one record. "Nothing happens" is not a case. */
export const Edit = <M extends Schema.Top>(model: M) =>
  Schema.TaggedUnion({
    Added: { after: model },
    Changed: { before: model, after: model },
    Removed: { before: model },
  });
export type Edit<M extends Schema.Top> = ReturnType<typeof Edit<M>>["Type"];

declare const At: unique symbol;
/** A place that takes each named moment. `unknown` would take none of them. */
// oxlint-disable-next-line typescript/no-explicit-any
export type AnyMoment = any;

/** All records at one moment. */
export type State<G extends Models, Moment extends string = AnyMoment> = {
  readonly [N in keyof G]: HashMap.HashMap<KeyOf<G[N]>, G[N]["Type"]>;
} & { readonly [At]?: (moment: Moment) => Moment };

/** The difference between two moments. It can only follow a change that ends where it starts. */
export type Change<
  G extends Models,
  From extends string = AnyMoment,
  To extends string = AnyMoment,
> = {
  readonly [N in keyof G]: HashMap.HashMap<KeyOf<G[N]>, Edit<G[N]>>;
} & { readonly [At]?: (from: From, to: To) => readonly [From, To] };

type Rows<G extends Models> = { readonly [N in keyof G]: ReadonlyArray<G[N]["Type"]> };
declare const Safe: unique symbol;
/** Rows that a store with unique values can take in any order. Only `converge` makes one. */
export interface Step<G extends Models> {
  readonly [Safe]: true;
  readonly remove: Rows<G>;
  readonly put: Rows<G>;
  /** Everything that the store holds after this step. */
  readonly next: State<G>;
}

export interface Store<G extends Models, A = void, E = never> {
  readonly read: Effect.Effect<State<G, "Live">, E>;
  readonly write: (step: Step<G>) => Effect.Effect<A, E>;
}

/** Two records want one value. */
export class Contested extends Data.TaggedError("Contested")<{
  readonly model: string;
  readonly field: string;
  readonly value: string;
  readonly holders: ReadonlyArray<string>;
}> {}

export interface Relation<G extends Models> extends Differ.Differ<State<G>, Change<G>> {
  readonly models: G;
  /** Every value that more than one record wants. */
  readonly contests: (records: Partial<Rows<G>>) => ReadonlyArray<Contested>;
  readonly state: <const M extends string>(
    moment: M,
    records: Partial<Rows<G>>,
  ) => Result.Result<State<G, M>, Contested>;
  readonly diff: <A extends string, B extends string>(
    from: State<G, A>,
    to: State<G, B>,
  ) => Change<G, A, B>;
  readonly patch: <A extends string, B extends string>(
    from: State<G, A>,
    change: Change<G, A, B>,
  ) => State<G, B>;
  readonly combine: <A extends string, B extends string, C extends string>(
    first: Change<G, A, B>,
    second: Change<G, B, C>,
  ) => Change<G, A, C>;
  readonly inverse: <A extends string, B extends string>(
    change: Change<G, A, B>,
  ) => Change<G, B, A>;
  readonly isEmpty: (change: Change<G>) => boolean;
  /**
   * Makes the store hold what is wanted, in at most two steps. The first only
   * takes away, and a part of a valid state is valid. The second only claims
   * values that no record holds.
   */
  readonly converge: <A, E, R>(
    live: State<G, "Live">,
    wanted: State<G, "Wanted">,
    write: (step: Step<G>) => Effect.Effect<A, E, R>,
  ) => Effect.Effect<Array<A>, E, R>;
  /** A store that checks every single row, as a database does. */
  readonly memory: Effect.Effect<Store<G, void, Contested>>;
  readonly Change: Schema.Codec<Change<G>, Schema.JsonObject>;
}

type Value = Schema.Json;
type Row = Readonly<Record<string, Value>>;
type Table = HashMap.HashMap<string, Row>;
type Edits = HashMap.HashMap<string, Edit<typeof AnyRow>>;
type Tables<A> = Readonly<Record<string, A>>;
type AllRows = Tables<ReadonlyArray<Row>>;

const AnyRow = Schema.Record(Schema.String, Schema.Json);
const edits = Edit(AnyRow);

const before = edits.match({
  Added: () => Option.none<Row>(),
  Changed: ({ before }) => Option.some(before),
  Removed: ({ before }) => Option.some(before),
});
const after = edits.match({
  Added: ({ after }) => Option.some(after),
  Changed: ({ after }) => Option.some(after),
  Removed: () => Option.none<Row>(),
});
const invert = edits.match({
  Added: ({ after }) => edits.cases.Removed.make({ before: after }),
  Changed: ({ before, after }) => edits.cases.Changed.make({ before: after, after: before }),
  Removed: ({ before }) => edits.cases.Added.make({ after: before }),
});
const between = (
  from: Option.Option<Row>,
  to: Option.Option<Row>,
): Option.Option<Edit<typeof AnyRow>> => {
  if (Equal.equals(from, to)) {
    return Option.none();
  }
  return Option.match(from, {
    onNone: () => Option.map(to, (after) => edits.cases.Added.make({ after })),
    onSome: (before) =>
      Option.some(
        Option.match(to, {
          onNone: () => edits.cases.Removed.make({ before }),
          onSome: (after) => edits.cases.Changed.make({ before, after }),
        }),
      ),
  });
};

const zip = <A>(
  one: HashMap.HashMap<string, A>,
  other: HashMap.HashMap<string, A>,
  f: (one: Option.Option<A>, other: Option.Option<A>) => ReturnType<typeof between>,
): Edits =>
  HashMap.compact(
    HashMap.fromIterable(
      [...HashMap.keys(one), ...HashMap.keys(other)].map(
        (key) => [key, f(HashMap.get(one, key), HashMap.get(other, key))] as const,
      ),
    ),
  );

/** Each key and each unique value is text. An absent one is not in the way of anybody. */
const textAt = (row: Row, field: string): Option.Option<string> =>
  Option.filter(Option.fromUndefinedOr(row[field]), Predicate.isString);

const rolesOf = ({ fields }: Model) => {
  const marked = (role: string) =>
    Object.entries(fields).flatMap(([name, field]) =>
      Schema.resolveAnnotationsKey(field)?.[Role] === role ? [name] : [],
    );
  const [key] = marked("key");
  if (key === undefined) {
    throw new Error("A model needs one field that is a `Relation.Key`.");
  }

  return { key, unique: marked("unique") };
};

/** Every table is there: `core` makes them all, and only from the models. */
const at = <A>(tables: Tables<A>, name: string): A => Option.getOrThrow(Record.get(tables, name));

/**
 * The same operations for every relation. Here a model is only a name, and a
 * record is only JSON.
 */
const core = (models: Models) => {
  const roles = Record.map(models, rolesOf);
  const names = Object.keys(roles);
  const each = <A>(f: (name: string) => A): Tables<A> => Record.map(roles, (_, name) => f(name));
  const keyOf = (name: string, row: Row) => Option.getOrThrow(textAt(row, at(roles, name).key));

  const contests = (records: Partial<AllRows>) =>
    names.flatMap((model) => {
      const { key, unique } = at(roles, model);
      return [key, ...unique].flatMap((field) => {
        const holders = Map.groupBy(records[model] ?? [], (row) =>
          Option.getOrUndefined(textAt(row, field)),
        );
        return [...holders].flatMap(([value, rows]) =>
          value === undefined || rows.length === 1
            ? []
            : [
                new Contested({
                  model,
                  field,
                  value,
                  holders: rows.map((row) => keyOf(model, row)),
                }),
              ],
        );
      });
    });

  const state = (_moment: string, records: Partial<AllRows>) => {
    const [contested] = contests(records);
    if (contested) {
      return Result.fail(contested);
    }
    return Result.succeed(
      each((name) =>
        HashMap.fromIterable((records[name] ?? []).map((row) => [keyOf(name, row), row] as const)),
      ),
    );
  };

  const diff = (from: Tables<Table>, to: Tables<Table>) =>
    each((name) => zip(at(from, name), at(to, name), between));

  /** What live and wanted agree on: no removed record, and no unique value that must move. */
  const release = (live: Tables<Table>, wanted: Tables<Table>) =>
    each((name) => {
      const { unique } = at(roles, name);
      return HashMap.filterMap(at(live, name), (row, key) =>
        Result.fromOption(
          Option.map(HashMap.get(at(wanted, name), key), (next) =>
            Record.filter(row, (value, field) => !unique.includes(field) || value === next[field]),
          ),
          () => undefined,
        ),
      );
    });

  const step = (from: Tables<Table>, to: Tables<Table>) => {
    const change = diff(from, to);
    const editsOf = (name: string) => HashMap.toValues(at(change, name));
    return {
      remove: each((name) =>
        editsOf(name).flatMap((edit) => (edits.guards.Removed(edit) ? [edit.before] : [])),
      ),
      put: each((name) => editsOf(name).flatMap((edit) => Option.toArray(after(edit)))),
      next: to,
    };
  };
  type CoreStep = ReturnType<typeof step>;
  const hasRows = ({ put, remove }: CoreStep) =>
    names.some((name) => at(put, name).length + at(remove, name).length > 0);

  const empty = each(() => HashMap.empty<string, Row>());

  return {
    models,
    contests,
    state,
    diff,
    empty,
    patch: (from: Tables<Table>, change: Tables<Edits>) =>
      each((name) =>
        HashMap.reduce(at(change, name), at(from, name), (table, edit, key) =>
          HashMap.modifyAt(table, key, () => after(edit)),
        ),
      ),
    combine: (first: Tables<Edits>, second: Tables<Edits>) =>
      each((name) =>
        zip(at(first, name), at(second, name), (one, other) =>
          between(
            Option.flatMap(
              Option.orElse(one, () => other),
              before,
            ),
            Option.flatMap(
              Option.orElse(other, () => one),
              after,
            ),
          ),
        ),
      ),
    inverse: (change: Tables<Edits>) =>
      each((name) => HashMap.map(at(change, name), (edit) => invert(edit))),
    isEmpty: (change: Tables<Edits>) => names.every((name) => HashMap.isEmpty(at(change, name))),
    converge: <A, E, R>(
      live: Tables<Table>,
      wanted: Tables<Table>,
      write: (step: CoreStep) => Effect.Effect<A, E, R>,
    ) => {
      const middle = release(live, wanted);
      return Effect.forEach([step(live, middle), step(middle, wanted)].filter(hasRows), write);
    },
    memory: Effect.gen(function* () {
      const live = yield* Ref.make(empty);
      const save = Effect.fnUntraced(function* (
        name: string,
        key: string,
        row: Option.Option<Row>,
      ) {
        const now = yield* Ref.get(live);
        const next = { ...now, [name]: HashMap.modifyAt(at(now, name), key, () => row) };
        const rows = Record.map(next, (table) => HashMap.toValues(table));
        yield* Ref.set(live, yield* Effect.fromResult(state("Live", rows)));
      });
      const saveAll = (rows: AllRows, content: (row: Row) => Option.Option<Row>) =>
        Effect.forEach(
          names,
          (name) =>
            Effect.forEach(at(rows, name), (row) => save(name, keyOf(name, row), content(row))),
          { discard: true },
        );
      return {
        read: Ref.get(live),
        write: ({ remove, put }: CoreStep) =>
          Effect.andThen(
            saveAll(remove, () => Option.none()),
            saveAll(put, Option.some),
          ),
      };
    }),
    Change: Schema.toCodecJson(
      Schema.Struct(Record.map(models, (model) => Schema.HashMap(Schema.String, Edit(model)))),
    ),
  };
};

export const make = <const G extends Models>(models: G): Relation<G> =>
  // The core forgets which record belongs to which model, and `Relation` says it
  // again. `test/relation.types.ts` and the laws hold the two together.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions
  core(models) as unknown as Relation<G>;
