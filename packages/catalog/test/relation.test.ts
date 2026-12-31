import { describe, expect, it } from "@effect/vitest";
import { Effect, Equal, HashMap, Result, Schema } from "effect";
import * as Relation from "~/relation";

const Id = Schema.Literals(["a", "b", "c", "d"]);
const Name = Schema.Literals(["X", "Y", "Z", "W"]);
const Item = Schema.Struct({
  id: Relation.Key(Id),
  size: Schema.Literals([1, 2]),
  price: Schema.optionalKey(Schema.Literals([1, 2, 3])),
  // The rule survives a later annotation.
  sku: Relation.Unique(Name).annotate({ title: "SKU" }),
  barcode: Relation.Unique(Name),
});
type Item = typeof Item.Type;
const Shelf = Relation.make({ items: Item });
type G = typeof Shelf.models;
type State = Relation.State<G>;
const Raw = Schema.Array(Item);
const legal = <M extends string>(moment: M, raw: ReadonlyArray<Item>) => {
  let kept: ReadonlyArray<Item> = [];
  for (const item of raw) {
    const next = [...kept, item];
    if (Result.isSuccess(Shelf.state(moment, { items: next }))) {
      kept = next;
    }
  }
  return Result.getOrThrow(Shelf.state(moment, { items: kept }));
};
const same = <A, B>(one: A, other: B) => expect(Equal.equals(one, other)).toBe(true);
const seen = { runs: 0, both: 0 };

/** Refuses a taken name at every single row, as Medusa's database does. */
const strict = (start: State, turn: number) => {
  const shop = { state: start as Relation.State<G, "Live">, steps: 0 };
  const turned = <A>(rows: ReadonlyArray<A>) => rows.map((_, i) => rows[(i + turn) % rows.length]!);
  const save = (id: string, row: ReadonlyArray<Item>) => {
    const rest = [...HashMap.values(shop.state.items)].filter((item) => item.id !== id);
    shop.state = Result.getOrThrow(Shelf.state("Live", { items: [...rest, ...row] }));
  };
  return Object.assign(shop, {
    write: ({ remove, put, next }: Relation.Step<G>) =>
      Effect.sync(() => {
        shop.steps += 1;
        const writes = turned([
          ...remove.items.map((r) => () => save(r.id, [])),
          ...put.items.map((r) => () => save(r.id, [r])),
        ]);
        for (const write of turn % 2 ? writes.reverse() : writes) {
          write();
        }
        same(shop.state, next);
      }),
  });
};
const runs = { arbitrary: { runs: 2000 }, timeout: 30_000 };

describe("the laws, for any two states", () => {
  it.prop(
    "no difference between a state and itself",
    [Raw],
    ([a]) => {
      expect(Shelf.isEmpty(Shelf.diff(legal("A", a), legal("B", a)))).toBe(true);
    },
    runs,
  );
  it.prop(
    "patch reaches the state that diff was made for",
    [Raw, Raw],
    ([a, b]) => {
      const [x, y] = [legal("A", a), legal("B", b)];
      same(Shelf.patch(x, Shelf.diff(x, y)), y);
    },
    runs,
  );
  it.prop(
    "two changes in a row are one change",
    [Raw, Raw, Raw],
    ([a, b, c]) => {
      const [x, y, z] = [legal("A", a), legal("B", b), legal("C", c)];
      same(Shelf.combine(Shelf.diff(x, y), Shelf.diff(y, z)), Shelf.diff(x, z));
    },
    runs,
  );
  it.prop(
    "the inverse undoes, and cancels out",
    [Raw, Raw],
    ([a, b]) => {
      const [x, y] = [legal("A", a), legal("B", b)];
      const change = Shelf.diff(x, y);
      same(Shelf.patch(y, Shelf.inverse(change)), x);
      expect(Shelf.isEmpty(Shelf.combine(change, Shelf.inverse(change)))).toBe(true);
    },
    runs,
  );
  it.prop(
    "a strict store takes every write of converge, in any row order",
    [Raw, Raw, Schema.Literals([0, 1, 2, 3, 4, 5])],
    ([a, b, turn]) => {
      const [x, y] = [legal("Live", a), legal("Wanted", b)];
      const shop = strict(x, turn);
      Effect.runSync(Shelf.converge(x, y, shop.write));
      seen.runs += 1;
      if (shop.steps === 2) {
        seen.both += 1;
      }
      same(shop.state, y);
    },
    runs,
  );
  it.prop(
    "a stop after any step is repaired by the next run",
    [Raw, Raw],
    ([a, b]) => {
      const [x, y] = [legal("Live", a), legal("Wanted", b)];
      const shop = strict(x, 0);
      Effect.runSync(
        Effect.ignore(
          Shelf.converge(x, y, (step) => (shop.steps ? Effect.fail("stop") : shop.write(step))),
        ),
      );
      Effect.runSync(Shelf.converge(shop.state, y, shop.write));
      same(shop.state, y);
    },
    runs,
  );
  it.prop(
    "a change goes to JSON and back",
    [Raw, Raw],
    ([a, b]) => {
      const change = Shelf.diff(legal("A", a), legal("B", b));
      same(
        Schema.decodeUnknownSync(Shelf.Change)(
          // As the database does it. `structuredClone` would keep what JSON drops.
          // oxlint-disable-next-line unicorn/prefer-structured-clone
          JSON.parse(JSON.stringify(Schema.encodeSync(Shelf.Change)(change))),
        ),
        change,
      );
    },
    runs,
  );
  it("runs that often, with enough two-step cases", () => {
    expect(seen.runs).toBeGreaterThanOrEqual(2000);
    expect(seen.both).toBeGreaterThan(500);
  });
});
