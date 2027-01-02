import {
  Combobox,
  ComboboxDisclosure,
  ComboboxItem,
  ComboboxItemCheck,
  ComboboxPopover,
  ComboboxProvider,
} from "@ariakit/react";
import { CheckMini, TrianglesMini } from "@medusajs/icons";
import { clx, Text } from "@medusajs/ui";
import { useDeferredValue, useState } from "react";
import type { ReactNode, SyntheticEvent } from "react";
import { bare } from "../../lib/text";

interface Option {
  readonly id: string;
  readonly name: string;
}

interface PickProps {
  readonly id?: string;
  readonly label?: string;
  readonly options: ReadonlyArray<Option>;
  readonly value: string | null;
  readonly placeholder: string;
  /** What the list says when no option has the typed text. */
  readonly nothing: string;
  /** In a cell of a sheet: it opens at once, with this text typed already. */
  readonly start?: string;
  readonly onChange: (value: string | null) => void;
}

/** One of many, which an Operator finds by typing. An empty text takes the value away. */
export function Pick({
  id,
  label,
  options,
  value,
  placeholder,
  nothing,
  start,
  onChange,
}: PickProps): ReactNode {
  const selected = options.find((option) => option.id === value)?.name ?? "";
  /** What the Operator types, while the list is open. */
  const [draft, setDraft] = useState(start || undefined);
  const [isOpen, setIsOpen] = useState(start !== undefined);
  const typed = useDeferredValue(draft ?? "");
  const found = options.filter(({ name }) => bare(name).includes(bare(typed)));

  const toggle = (next: boolean): void => {
    setIsOpen(next);
    if (!next) {
      setDraft(undefined);
      if (draft === "") {
        onChange(null);
      }
    }
  };

  return (
    <ComboboxProvider
      open={isOpen}
      setOpen={toggle}
      value={draft ?? selected}
      setValue={setDraft}
      selectedValue={value ?? ""}
      setSelectedValue={(next: string) => {
        setDraft(undefined);
        onChange(next === "" ? null : next);
      }}
    >
      <div
        className={clx(
          "relative flex w-full items-center",
          start === undefined
            ? "bg-ui-bg-field shadow-borders-base hover:bg-ui-bg-field-hover has-[input:focus]:shadow-borders-interactive-with-active h-7 rounded-md transition-shadow"
            : "h-full",
        )}
      >
        <Combobox
          id={id}
          aria-label={label}
          // Before the first key, Enter must not replace the value with the first of the list.
          autoSelect={draft !== undefined}
          autoFocus={start !== undefined}
          onFocus={draft === undefined ? selectAll : undefined}
          onClick={draft === undefined ? selectAll : undefined}
          onKeyDown={({ key }) => {
            if (key === "Escape") {
              setIsOpen(false);
              setDraft(undefined);
            }
            const [first] = found;
            if (key === "Tab" && draft && first) {
              onChange(first.id);
            }
          }}
          placeholder={placeholder}
          className="txt-compact-small text-ui-fg-base placeholder:text-ui-fg-muted size-full bg-transparent pr-8 outline-none"
          style={{ paddingLeft: start === undefined ? 8 : 12 }}
        />
        <ComboboxDisclosure className="text-ui-fg-muted absolute inset-y-0 right-0 grid w-8 place-items-center">
          <TrianglesMini />
        </ComboboxDisclosure>
      </div>
      <ComboboxPopover
        portal={start !== undefined}
        sameWidth
        gutter={4}
        className="bg-ui-bg-component shadow-elevation-flyout z-50 max-h-[min(18rem,var(--popover-available-height))] overflow-y-auto rounded-lg p-1 outline-none"
      >
        {found.map((option) => (
          <ComboboxItem
            key={option.id}
            value={option.id}
            setValueOnClick={false}
            className="txt-compact-small data-active-item:bg-ui-bg-component-hover grid cursor-pointer grid-cols-[1.25rem_minmax(0,1fr)] items-center gap-x-2 rounded-md px-2 py-1.5"
          >
            <ComboboxItemCheck className="grid place-items-center">
              <CheckMini />
            </ComboboxItemCheck>
            <span className="truncate">{option.name}</span>
          </ComboboxItem>
        ))}
        {found.length === 0 && (
          <Text size="small" className="text-ui-fg-subtle px-2 py-1.5">
            {nothing}
          </Text>
        )}
      </ComboboxPopover>
    </ComboboxProvider>
  );
}

/** For the drawer around a `Pick`: Escape closes the open list, and only the next one the drawer. */
export const leaveEscapeToList = (event: KeyboardEvent): void => {
  if (document.activeElement?.matches("[role=combobox][aria-expanded=true]")) {
    event.preventDefault();
  }
};

/** The value is one thing, not a text to edit: the first key replaces it. */
const selectAll = ({ currentTarget }: SyntheticEvent<HTMLInputElement>): void =>
  currentTarget.select();
