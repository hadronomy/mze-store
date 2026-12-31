import { Array, Data, Effect, Match, Option, Runtime, Schema } from "effect";

import {
  bad as badSpan,
  cut,
  elapsed,
  empty,
  fail,
  line,
  ok as okSpan,
  pass,
  prose,
  quiet,
  strong,
  upTo,
  warn,
} from "./text.ts";
import type { Line, Span } from "./text.ts";

/** What is true of one thing. Only `Ok` can omit the reason, so nobody sees a mark without one. */
export type State = Data.TaggedEnum<{
  /** The fact is for a thing that a person reads also when it is correct, such as a version. */
  Ok: { readonly fact: Option.Option<string> };
  /** Nobody must act, and it is good to know. */
  Notice: { readonly reason: string };
  /** Somebody must act. `help` says how. */
  Bad: { readonly reason: string; readonly help: Option.Option<string> };
}>;
export const State = Data.taggedEnum<State>();

export const ok: State = State.Ok({ fact: Option.none() });
export const fact = (text: string): State => State.Ok({ fact: Option.some(text) });
export const notice = (reason: string): State => State.Notice({ reason });
export const bad = (reason: string, help?: string): State =>
  State.Bad({ reason, help: Option.fromUndefinedOr(help) });

export interface Item<out Group extends string = string> {
  readonly group: Group;
  readonly name: string;
  readonly state: State;
}

/**
 * The answer of a command, and what it means.
 *
 * The terminal, the log, the exit code and the badge all come from the items,
 * so they cannot disagree. `--json` is the encoding of `result`.
 */
export interface View<A, I, Group extends string> {
  /** What one item is, such as `check`. */
  readonly noun: string;
  readonly result: Schema.Codec<A, I>;
  /** Each group has its place, and an item in another group does not compile. */
  readonly groups: ReadonlyArray<Group>;
  readonly items: (result: A) => ReadonlyArray<Item<NoInfer<Group>>>;
}

export const make = <A, I, const Group extends string>(view: View<A, I, Group>) => view;

type Fault = Item & { readonly state: Extract<State, { readonly _tag: "Bad" }> };
const isFault = (item: Item): item is Fault => State.$is("Bad")(item.state);

type Remarkable = Item & { readonly state: Exclude<State, { readonly _tag: "Ok" }> };
const isRemarkable = (item: Item): item is Remarkable => !State.$is("Ok")(item.state);

/** A command whose answer has a fault. Its view is on the screen when this occurs. */
export class Rejected extends Schema.TaggedError<Rejected, { readonly brand: unique symbol }>()(
  "Rejected",
  { noun: Schema.String, faults: Schema.NonEmptyArray(Schema.String) },
) {
  override readonly [Runtime.errorExitCode] = 1;
  override readonly [Runtime.errorReported] = false;
  override get message() {
    return `${counted(this.faults.length, this.noun)} failed: ${this.faults.join(", ")}`;
  }
}

/** An answer with its meaning, before an output shows it. */
export interface Outcome {
  readonly noun: string;
  readonly groups: ReadonlyArray<string>;
  readonly items: ReadonlyArray<Item>;
  readonly millis: number;
  readonly json: Effect.Effect<string>;
  /** Fails when an item is bad, so the badge and the exit code agree. */
  readonly verdict: Effect.Effect<void, Rejected>;
}

export const outcome = <A, I, Group extends string>(
  view: View<A, I, Group>,
  result: A,
  millis: number,
): Outcome => {
  const items = view.items(result);
  return {
    groups: view.groups,
    items,
    json: Effect.orDie(Schema.encodeEffect(Schema.fromJsonString(view.result))(result)),
    millis,
    noun: view.noun,
    verdict: Array.match(items.filter(isFault), {
      onEmpty: () => Effect.void,
      onNonEmpty: (faults) =>
        Effect.fail(
          new Rejected({ faults: Array.map(faults, ({ name }) => name), noun: view.noun }),
        ),
    }),
  };
};

const counted = (size: number, noun: string) => `${size} ${noun}${size === 1 ? "" : "s"}`;

const count = ({ items }: Outcome, tag: State["_tag"]) =>
  items.filter(({ state }) => state._tag === tag).length;

/** The verdict in words, such as `2 of 14 checks failed, 1 notice`. */
const say = (self: Outcome): string => {
  const faults = count(self, "Bad");
  const notices = count(self, "Notice");
  const all = counted(self.items.length, self.noun);
  return [
    faults === 0 ? all : `${faults} of ${all} failed`,
    ...(notices === 0 ? [] : [counted(notices, "notice")]),
  ].join(", ");
};

/** An answer that comes at once has nothing to say about its time. */
const took = ({ millis }: Outcome): Line =>
  millis < 100 ? empty : line`  ${quiet(elapsed(millis))}`;

const cells = {
  Ok: okSpan("▮"),
  Notice: warn("!"),
  Bad: badSpan("✗"),
} satisfies Record<State["_tag"], Span>;

const words = {
  Ok: okSpan("ok  "),
  Notice: warn("note"),
  Bad: badSpan("FAIL"),
} satisfies Record<State["_tag"], Span>;

const MARGIN = 2;
const GUTTER = 2;

/** Splits text between its words. A word that is longer than the size stays complete. */
const wrap = (text: string, size: number): ReadonlyArray<string> =>
  text.split("\n").flatMap((source) => {
    const lines: Array<string> = [];
    for (const word of source.split(" ")) {
      const last = lines.at(-1);
      if (last === undefined || `${last} ${word}`.length > size) {
        lines.push(word);
      } else {
        lines[lines.length - 1] = `${last} ${word}`;
      }
    }
    return lines;
  });

/** The answer for a person: one strip for each group, then what needs attention, then the facts. Things with one reason are one remark. */
const picture = (self: Outcome, columns: number): ReadonlyArray<Line> => {
  const names = Math.max(12, ...self.groups.map((group) => group.length));
  const start = MARGIN + names + GUTTER;
  const inGroup = (group: string) => self.items.filter((item) => item.group === group);

  const board = self.groups.flatMap((group) => {
    const all = inGroup(group);
    if (all.length === 0) {
      return [];
    }
    const head = line`  ${strong(group.padEnd(names))}  ${quiet(String(all.length).padStart(3))}  `;
    return [line`${head}${all.map(({ state }) => cells[state._tag])}`];
  });

  const remark = (things: Array.NonEmptyReadonlyArray<Remarkable>): ReadonlyArray<Line> => {
    const { group, state } = things[0];
    const { help, tone } = Match.valueTags(state, {
      Bad: (bad) => ({ help: Option.toArray(bad.help), tone: badSpan }),
      Notice: () => ({ help: [], tone: warn }),
    });
    return [
      ...wrap(things.map(({ name }) => name).join(", "), columns - start).map((text) => [
        strong(text),
      ]),
      ...wrap(state.reason, columns - start).map((text) => [tone(text)]),
      ...help.map(prose),
    ].map(
      (text, index) =>
        line`${upTo(start, line`${tone("┃")} ${strong(index === 0 ? group : "")}`)}${text}`,
    );
  };
  // Faults come first, because a notice can wait.
  const remarks = (["Bad", "Notice"] as const).flatMap((tag) =>
    Object.values(
      Array.groupBy(
        self.items.filter(isRemarkable).filter(({ state }) => state._tag === tag),
        ({ group, state }) => `${group}\n${state.reason}`,
      ),
    ).flatMap(remark),
  );

  const facts = self.groups.flatMap((group) => {
    const known = inGroup(group).flatMap(({ name, state }) =>
      State.$is("Ok")(state) && Option.isSome(state.fact) ? [{ name, text: state.fact.value }] : [],
    );
    const column = Math.max(0, ...known.map(({ name }) => name.length)) + GUTTER;
    return known.map(({ name, text }, index) => {
      const head = upTo(start, line`  ${quiet(index === 0 ? group : "")}`);
      return line`${head}${name.padEnd(column)}${quiet(cut(text, columns - start - column))}`;
    });
  });

  const badge = count(self, "Bad") === 0 ? pass(" PASS ") : fail(" FAIL ");
  const verdict = line`${upTo(start, line` ${badge}`)}${strong(say(self))}${took(self)}`;

  return [board, remarks, facts, [verdict]].flatMap((lines) =>
    lines.length === 0 ? [] : [empty, ...lines],
  );
};

/** The answer for a pipe or a log. Each line is complete, so `grep` finds everything about a word. */
const log = (self: Outcome): ReadonlyArray<Line> => [
  ...self.items.flatMap(({ group, name, state }) => {
    const head = line`${words[state._tag]}  ${group}  ${name}`;
    return State.$match(state, {
      Ok: ({ fact }) => [
        line`${head}${Option.match(fact, { onNone: () => "", onSome: (text) => `: ${text}` })}`,
      ],
      Notice: ({ reason }) => [line`${head}: ${prose(reason)}`],
      Bad: ({ help, reason }) => [
        ...reason.split("\n").map((text) => line`${head}: ${prose(text)}`),
        ...Option.toArray(help).map((text) => line`help  ${group}  ${name}: ${prose(text)}`),
      ],
    });
  }),
  line`${count(self, "Bad") === 0 ? words.Ok : words.Bad}  ${strong(say(self))}${took(self)}`,
];

/** Without a width there is no terminal, and the reader is a program or a log. */
export const render = (self: Outcome, columns: Option.Option<number>): ReadonlyArray<Line> =>
  Option.match(columns, { onNone: () => log(self), onSome: (size) => picture(self, size) });

export * as View from "./view.ts";
