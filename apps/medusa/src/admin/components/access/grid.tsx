import { CheckMini, Clock, Key, TriangleRightMini } from "@medusajs/icons";
import { Text, Tooltip, clx } from "@medusajs/ui";
import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Shop } from "../../../access/shop";
import type { AbilityId } from "../../../access/shop";
import { Fold } from "../catalog/fold";
import { TURN } from "../catalog/motion";
import { Segments } from "../segments";

/** One group or one Program, as a column. */
export interface Column {
  readonly id: string;
  readonly name: string;
  readonly note: string;
  /** What it can do now, and what it could do before the changes on this page. */
  readonly held: ReadonlyArray<AbilityId>;
  readonly before: ReadonlyArray<AbilityId>;
  /** Why nobody can change this cell. */
  readonly refusal: (ability: AbilityId) => string | undefined;
  /** What is special about this cell, such as a person who has the Ability for a short time. */
  readonly noteOf?: (ability: AbilityId) => ReactNode;
}

interface GridProps {
  readonly label: string;
  readonly columns: ReadonlyArray<Column>;
  readonly selected: string;
  readonly corner?: ReactNode;
  readonly onSelect: (id: string) => void;
  readonly onToggle: (id: string, ability: AbilityId) => void;
}

const ROW =
  "grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] @xl:grid-cols-[minmax(0,1.55fr)_repeat(var(--columns),minmax(0,1fr))]";
const CELL =
  "focus-visible:shadow-borders-focus min-w-0 items-center px-4 text-left outline-none transition-colors duration-100";
const HOVER = "hover:bg-ui-bg-base-hover";

/** A narrow page has room for one column. */
const ofColumn = (isSelected: boolean) =>
  isSelected ? "flex @xl:bg-ui-bg-subtle @xl:hover:bg-ui-bg-subtle-hover" : "hidden @xl:flex";

/** Who can do what: the areas of the shop down, the groups across. An area opens to show its Abilities. */
export function Grid({
  label,
  columns,
  selected,
  corner,
  onSelect,
  onToggle,
}: GridProps): ReactNode {
  const [open, setOpen] = useState<ReadonlyArray<string>>(
    Shop.areas.slice(0, 1).map(({ name }) => name),
  );
  const turn = (area: string) =>
    setOpen((now) => (now.includes(area) ? now.filter((other) => other !== area) : [...now, area]));
  const style: CSSProperties & { "--columns": number } = { "--columns": columns.length };

  return (
    <div role="group" aria-label={label} className="min-w-0" style={style}>
      <div className="flex items-center justify-between gap-3 overflow-x-auto border-b px-6 py-3 @xl:hidden">
        <Segments
          label={label}
          value={selected}
          segments={columns.map(({ id, name }) => ({ value: id, label: name }))}
          onChange={onSelect}
        />
        {corner}
      </div>
      <div className={clx(ROW, "hidden border-b @xl:grid")}>
        <div className="flex items-center px-6">{corner}</div>
        {columns.map(({ id, name, note }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === selected}
            onClick={() => onSelect(id)}
            className={clx(
              CELL,
              id === selected ? "bg-ui-bg-subtle" : HOVER,
              "flex min-h-[58px] flex-col items-start justify-center",
            )}
          >
            <Text
              as="span"
              size="small"
              leading="compact"
              weight="plus"
              className="max-w-full truncate"
            >
              {name}
            </Text>
            <Text
              as="span"
              size="xsmall"
              className="text-ui-fg-subtle max-w-full truncate tabular-nums"
            >
              {note}
            </Text>
          </button>
        ))}
      </div>
      <div className="divide-y">
        {Shop.areas.map(({ name, abilities }) => {
          const isOpen = open.includes(name);
          const ids = abilities.map(({ id }) => id);

          return (
            <section key={name} aria-label={name}>
              <div className={clx(ROW, "grid")}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => turn(name)}
                  className={clx(CELL, HOVER, "flex min-h-[42px] gap-x-2 pl-5")}
                >
                  <TriangleRightMini
                    className={clx("text-ui-fg-muted shrink-0", TURN, isOpen && "rotate-90")}
                  />
                  <Text as="span" size="small" leading="compact" weight="plus">
                    {name}
                  </Text>
                </button>
                {columns.map(({ id, held }) => (
                  <button
                    key={id}
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      onSelect(id);
                      // The first click on another column only looks at it.
                      if (id === selected || !isOpen) {
                        turn(name);
                      }
                    }}
                    className={clx(CELL, HOVER, ofColumn(id === selected), "gap-x-3")}
                  >
                    <Level ids={ids} held={held} />
                  </button>
                ))}
              </div>
              <Fold isOpen={isOpen}>
                <div>
                  {abilities.map(({ id: ability, title, proof }) => (
                    <div key={ability} className={clx(ROW, "grid")}>
                      <div className="flex min-h-9 min-w-0 items-center py-1.5 pl-[43px] pr-2">
                        <Text as="span" size="small" leading="compact" className="text-pretty">
                          {title}
                          {proof && (
                            <Tooltip content={`Asks for the passkey again after ${proof}.`}>
                              <Key className="text-ui-fg-muted ml-1.5 inline size-3.5 align-[-2px]" />
                            </Tooltip>
                          )}
                        </Text>
                      </div>
                      {columns.map((column) => (
                        <Mark
                          key={column.id}
                          column={column}
                          ability={ability}
                          className={ofColumn(column.id === selected)}
                          onToggle={() => {
                            onSelect(column.id);
                            onToggle(column.id, ability);
                          }}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </Fold>
            </section>
          );
        })}
      </div>
    </div>
  );
}

const firstWord = (title: string) => title.split(/[\s,]/u)[0] ?? title;

/** How far an area goes, in one word: the first word of its largest Ability. */
function wordFor(ids: ReadonlyArray<AbilityId>, held: ReadonlyArray<AbilityId>): string {
  const count = ids.filter((id) => held.includes(id)).length;
  const top = ids[count - 1];
  if (top === undefined) {
    return "None";
  }
  if (count === ids.length) {
    return "Full";
  }
  // With a gap in the middle, one word would say too much.
  return ids.slice(0, count).every((id) => held.includes(id))
    ? firstWord(Shop.get(top).title)
    : `${count} of ${ids.length}`;
}

const Level = ({
  ids,
  held,
}: {
  ids: ReadonlyArray<AbilityId>;
  held: ReadonlyArray<AbilityId>;
}): ReactNode => {
  const word = wordFor(ids, held);

  return (
    <>
      <span aria-hidden className="flex w-[45px] shrink-0 gap-x-[3px]">
        {ids.map((id) => (
          <span
            key={id}
            className={clx(
              "h-[5px] w-[9px] rounded-[1.5px] transition-colors duration-150",
              held.includes(id) ? "bg-ui-fg-base" : "bg-ui-border-strong opacity-60",
            )}
          />
        ))}
      </span>
      <Text
        as="span"
        size="small"
        leading="compact"
        className={clx("whitespace-nowrap", word === "None" && "text-ui-fg-muted")}
      >
        {word}
      </Text>
    </>
  );
};

function Mark({
  column: { name, held, before, refusal, noteOf },
  ability,
  className,
  onToggle,
}: {
  column: Column;
  ability: AbilityId;
  className: string;
  onToggle: () => void;
}): ReactNode {
  const has = held.includes(ability);
  const had = before.includes(ability);
  const why = refusal(ability);

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={has}
      aria-label={`${name}: ${Shop.get(ability).title}`}
      title={why}
      disabled={why !== undefined}
      onClick={onToggle}
      className={clx(
        CELL,
        "gap-x-2 disabled:cursor-default",
        why === undefined && HOVER,
        className,
      )}
    >
      <span className={clx("relative size-[15px] shrink-0", why !== undefined && "opacity-50")}>
        <CheckMini
          className={clx(
            "text-ui-fg-base absolute inset-0 transition-opacity duration-100",
            !has && "opacity-0",
          )}
        />
        <span
          className={clx(
            "bg-ui-fg-muted absolute inset-0 m-auto size-1 rounded-full transition-opacity duration-100",
            has && "opacity-0",
          )}
        />
      </span>
      <Text
        as="span"
        size="xsmall"
        leading="compact"
        className={clx(
          "text-ui-fg-subtle min-w-0 truncate",
          has && !had && "text-ui-tag-green-text",
          had && !has && "text-ui-tag-red-text",
        )}
      >
        {has === had ? noteOf?.(ability) : has ? "new" : "removed"}
      </Text>
    </button>
  );
}

/** Somebody who has the Ability for a short time, while the group does not. */
export const OnLoan = ({ name }: { name: string }): ReactNode => (
  <span className="flex items-center gap-x-1">
    <Clock className="size-3 shrink-0" />
    <span className="truncate">{name}</span>
  </span>
);
