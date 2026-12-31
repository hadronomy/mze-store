import { Button, Checkbox, Container, Text } from "@medusajs/ui";
import { useState } from "react";
import type { ReactNode } from "react";

const FIRST = 5;

interface SelectBlockProps<Item> {
  readonly items: ReadonlyArray<Item>;
  readonly idOf: (item: Item) => string;
  readonly title: string;
  readonly note?: string | undefined;
  /** Selects an item before the Operator does. */
  readonly isSelectedAtFirst: (item: Item) => boolean;
  readonly action: string;
  readonly isBusy: boolean;
  readonly isDisabled?: boolean;
  readonly onAction: (selected: ReadonlyArray<Item>) => void;
  readonly children: (item: Item) => ReactNode;
}

/** Work that waits for an Operator: select some of it, and one button does it. */
export function SelectBlock<Item>({
  items,
  idOf,
  title,
  note,
  isSelectedAtFirst,
  action,
  isBusy,
  isDisabled = false,
  onAction,
  children,
}: SelectBlockProps<Item>): ReactNode {
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [isOpen, setIsOpen] = useState(false);
  const isSelected = (item: Item) => choices.get(idOf(item)) ?? isSelectedAtFirst(item);
  const selected = items.filter(isSelected);
  const choose = (chosen: ReadonlyArray<Item>, value: boolean) =>
    setChoices(new Map([...choices, ...chosen.map((item) => [idOf(item), value] as const)]));

  return (
    <Container className="divide-y p-0">
      <div className="flex min-h-14 items-center gap-3 px-6 py-3">
        <Checkbox
          aria-label={`Select all: ${title}`}
          checked={
            selected.length === items.length || (selected.length > 0 ? "indeterminate" : false)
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
          className="tabular-nums"
          disabled={selected.length === 0 || isDisabled}
          isLoading={isBusy}
          onClick={() => onAction(selected)}
        >
          {action} {selected.length}
        </Button>
      </div>
      <ul className="divide-y">
        {(isOpen ? items : items.slice(0, FIRST)).map((item) => (
          <li key={idOf(item)}>
            <label className="hover:bg-ui-bg-base-hover flex min-h-12 cursor-pointer items-center gap-3 px-6 py-2">
              <Checkbox
                checked={isSelected(item)}
                onCheckedChange={(value) => choose([item], value === true)}
              />
              {children(item)}
            </label>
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
  <div className="px-4 py-2">
    <Button size="small" variant="transparent" isLoading={isLoading} onClick={onClick}>
      {children}
    </Button>
  </div>
);
