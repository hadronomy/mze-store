import { Button, Checkbox, Container, Text, clx } from "@medusajs/ui";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Fold } from "./fold";
import { PRESS } from "./motion";
import { HEAD } from "./row";

const FIRST = 5;
/** Long enough to read “Approved”, and then to close the row. */
const FAREWELL_MS = 600;

interface SelectBlockProps<Item> {
  readonly items: ReadonlyArray<Item>;
  readonly idOf: (item: Item) => string;
  /** How many there are without the filters. */
  readonly total: number;
  readonly titleOf: (count: number) => string;
  readonly note?: string | undefined;
  /** Selects an item before the Operator does. */
  readonly isSelectedAtFirst: (item: Item) => boolean;
  readonly action: string;
  readonly isBusy: boolean;
  readonly isDisabled?: boolean;
  readonly onAction: (selected: ReadonlyArray<Item>) => void;
  /** The Operator finished it here, so it says goodbye. An item that a filter hides goes at once. */
  readonly isDone: (item: Item) => boolean;
  /** One row. The checkbox goes in its lane. */
  readonly children: (item: Item, lane: ReactNode, isLeaving: boolean) => ReactNode;
}

/** Work that waits for an Operator: select some of it, and one button does it. */
export function SelectBlock<Item>({
  items,
  idOf,
  total,
  titleOf,
  note,
  isSelectedAtFirst,
  action,
  isBusy,
  isDisabled = false,
  onAction,
  isDone,
  children,
}: SelectBlockProps<Item>): ReactNode {
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [isOpen, setIsOpen] = useState(false);
  const leaving = useLeaving(items, idOf, isDone);
  const isSelected = (item: Item) => choices.get(idOf(item)) ?? isSelectedAtFirst(item);
  const selected = items.filter(isSelected);
  const choose = (chosen: ReadonlyArray<Item>, value: boolean) =>
    setChoices(new Map([...choices, ...chosen.map((item) => [idOf(item), value] as const)]));

  if (items.length + leaving.length === 0) {
    return null;
  }
  const title = items.length === total ? titleOf(total) : `${items.length} of ${titleOf(total)}`;
  const rows = leaving.reduce<ReadonlyArray<{ item: Item; isLeaving: boolean }>>(
    (shown, { item, index }) => shown.toSpliced(index, 0, { item, isLeaving: true }),
    (isOpen ? items : items.slice(0, FIRST)).map((item) => ({ item, isLeaving: false })),
  );

  return (
    <Container className="overflow-clip p-0">
      <div className={HEAD}>
        <Checkbox
          aria-label={`Select all: ${title}`}
          checked={
            (items.length > 0 && selected.length === items.length) ||
            (selected.length > 0 ? "indeterminate" : false)
          }
          onCheckedChange={(value) => choose(items, value === true)}
        />
        <div className="flex min-w-0 flex-1 flex-wrap gap-x-2">
          <Text size="small" leading="compact" weight="plus">
            {title}
          </Text>
          {note && (
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {note}
            </Text>
          )}
        </div>
        <Button
          size="small"
          variant="secondary"
          className={clx("tabular-nums", PRESS)}
          disabled={selected.length === 0 || isDisabled}
          isLoading={isBusy}
          onClick={() => onAction(selected)}
        >
          {action} {selected.length}
        </Button>
      </div>
      <ul>
        {rows.map(({ item, isLeaving }) => (
          <li key={idOf(item)}>
            <Fold isOpen={!isLeaving} className={clx(isLeaving && "delay-300")}>
              <label className="block cursor-pointer border-t">
                {children(
                  item,
                  <Checkbox
                    checked={isSelected(item)}
                    onCheckedChange={(value) => choose([item], value === true)}
                  />,
                  isLeaving,
                )}
              </label>
            </Fold>
          </li>
        ))}
      </ul>
      {items.length > FIRST && !isOpen && (
        <ShowMore onClick={() => setIsOpen(true)}>Show all {items.length}</ShowMore>
      )}
    </Container>
  );
}

export const ShowMore = ({
  children,
  onClick,
  isLoading = false,
}: {
  children: ReactNode;
  onClick: () => void;
  isLoading?: boolean;
}): ReactNode => (
  // The label starts where the pictures do.
  <div className="border-t py-2 pl-12">
    <Button size="small" variant="transparent" isLoading={isLoading} onClick={onClick}>
      {children}
    </Button>
  </div>
);

/** The finished items that just left the list, with the place where each one was. */
function useLeaving<Item>(
  items: ReadonlyArray<Item>,
  idOf: (item: Item) => string,
  isDone: (item: Item) => boolean,
) {
  const [previous, setPrevious] = useState(items);
  const [leaving, setLeaving] = useState<ReadonlyArray<{ item: Item; index: number }>>([]);
  if (previous !== items) {
    const ids = new Set(items.map(idOf));
    setPrevious(items);
    setLeaving(
      previous.flatMap((item, index) =>
        !ids.has(idOf(item)) && isDone(item) ? { item, index } : [],
      ),
    );
  }

  useEffect(() => {
    if (leaving.length === 0) {
      return;
    }
    const timer = setTimeout(() => setLeaving([]), FAREWELL_MS);

    return () => clearTimeout(timer);
  }, [leaving]);

  return leaving;
}
