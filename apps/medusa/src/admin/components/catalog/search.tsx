import { MagnifyingGlass } from "@medusajs/icons";
import { DataTable, IconButton, Input, Kbd, Tooltip, clx } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { CatalogFilters } from "../../lib/catalog-filters";
import { PRESS, REVEAL } from "./motion";

const PAUSE_MS = 200;

/**
 * Two icons beside a title. The search opens over the title, from its own
 * icon, and stays open while it holds a text.
 */
export function Search({
  filters: { q, search },
  children,
}: {
  filters: CatalogFilters;
  children: ReactNode;
}): ReactNode {
  const field = useRef<HTMLInputElement>(null);
  /** What the Operator types, until a short pause sends it. */
  const [draft, setDraft] = useState<string>();
  const [hasFocus, setHasFocus] = useState(false);
  // A key opens and closes the search at once. Only the pointer has something to follow with the eye.
  const [isInstant, setIsInstant] = useState(true);
  const text = draft ?? q;
  const isOpen = hasFocus || text !== "";

  useEffect(() => {
    if (draft === undefined) {
      return;
    }
    const timer = setTimeout(() => {
      search(draft);
      setDraft(undefined);
    }, PAUSE_MS);

    return () => clearTimeout(timer);
  }, [draft, search]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !isBusyElsewhere()) {
        event.preventDefault();
        setIsInstant(true);
        field.current?.focus();
        field.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="relative flex min-w-0 flex-1 basis-72 items-center gap-2">
      <div
        className={clx(
          "min-w-0 flex-1",
          !isInstant && "transition-opacity duration-150 motion-reduce:transition-none",
          isOpen && "opacity-0",
        )}
      >
        {children}
      </div>
      <Tooltip
        content={
          <>
            Search <Kbd>/</Kbd>
          </>
        }
      >
        {/* The field itself is in the tab order, so the keyboard does not need this button. */}
        <IconButton
          size="small"
          tabIndex={-1}
          aria-hidden
          className={clx(PRESS, isOpen && "invisible")}
          onClick={() => {
            setIsInstant(false);
            field.current?.focus();
          }}
        >
          <MagnifyingGlass />
        </IconButton>
      </Tooltip>
      <div
        role="search"
        className={clx(
          "absolute left-0 right-9 *:w-full",
          !isInstant && REVEAL,
          isOpen
            ? "[clip-path:inset(-4px_round_10px)]"
            : "pointer-events-none opacity-0 [clip-path:inset(0_0_0_calc(100%-1.75rem)_round_6px)]",
        )}
      >
        <Input
          ref={field}
          type="search"
          size="small"
          aria-label="Find a Product"
          placeholder="Find a Product, a size or a SKU"
          className="pr-12"
          value={text}
          onChange={({ target }) => setDraft(target.value)}
          onFocus={() => setHasFocus(true)}
          onBlur={() => setHasFocus(false)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") {
              return;
            }
            event.preventDefault();
            if (text === "") {
              setIsInstant(true);
              field.current?.blur();
            } else {
              setDraft("");
            }
          }}
        />
        <Kbd className="pointer-events-none absolute right-1 top-1 !w-fit max-md:hidden">Esc</Kbd>
      </div>
      <DataTable.FilterMenu tooltip="Filter" />
    </div>
  );
}

/** A “/” belongs to the field or the menu that is in use. */
const isBusyElsewhere = () =>
  document.activeElement?.matches("input, textarea, select, [contenteditable], [role^=menu]") ||
  document.querySelector("[role=dialog]") !== null;
