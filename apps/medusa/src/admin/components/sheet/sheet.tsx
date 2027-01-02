import { CheckMini } from "@medusajs/icons";
import { clx, Text, toast } from "@medusajs/ui";
import { memo, useRef, useState } from "react";
import type { ClipboardEvent, KeyboardEvent, ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { SheetProduct, SupplierBrandName } from "../../../api/admin/catalog/types";
import type { RolesInShort } from "../../lib/attribute-roles";
import { cellOf, COLUMNS, hintFor, readPaste } from "../../lib/sheet";
import type { CellState, Column, Patch, useSheetEdit } from "../../lib/sheet";
import { plural } from "../../lib/format";
import { useStable } from "../../lib/stable";
import { Thumbnail } from "../catalog/thumbnail";
import { Editor } from "./editors";
import type { Move } from "./editors";

const NAMES = {
  title: "Product",
  supplier_brand: "Supplier Brand",
  kind: "Kind",
  latin_name: "Latin name",
  content: "Content",
} as const satisfies Record<Column, string>;
/** The last column. It changes the pages of the shop, so the keys of the sheet do not write in it. */
const ROLES = COLUMNS.length;

const listed = new Intl.ListFormat("en");

const COLORS = {
  odoo: "text-ui-fg-subtle",
  own: "text-ui-fg-base",
  hint: "text-ui-fg-interactive",
  needed: "text-ui-tag-orange-text",
  empty: "text-ui-fg-muted",
} as const satisfies Record<CellState, string>;

const GRID =
  "grid max-md:w-max grid-cols-[10rem_10rem_7.5rem_10rem_7.5rem_13rem] md:min-w-[66rem] md:grid-cols-[minmax(13rem,2fr)_minmax(10rem,1.1fr)_7.5rem_minmax(10rem,1.1fr)_7.5rem_minmax(14rem,1.4fr)]";
const CELL = "border-ui-border-base flex h-11 min-w-0 items-center not-first:border-l";
const FIRST = "bg-ui-bg-base sticky left-0 z-[1]";

interface Place {
  readonly row: number;
  readonly column: number;
}

interface SheetProps {
  readonly products: ReadonlyArray<SheetProduct>;
  readonly brands: ReadonlyArray<SupplierBrandName>;
  readonly roles: ReadonlyMap<string, RolesInShort>;
  readonly edit: ReturnType<typeof useSheetEdit>["edit"];
  readonly undo: () => void;
  /** Some products changed, so they stay in view when they are complete. */
  readonly onTouch: (ids: ReadonlyArray<string>) => void;
  readonly onAcceptRoles: (keys: ReadonlyArray<string>) => void;
  readonly isBusy: boolean;
}

/**
 * The facts of many Products, by the keys of a spreadsheet. One cell has the focus,
 * and a cell becomes a field only while an Operator writes in it.
 */
export function Sheet({
  products,
  brands,
  roles,
  edit,
  undo,
  onTouch,
  onAcceptRoles,
  isBusy,
}: SheetProps): ReactNode {
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Place>({ row: 0, column: 0 });
  const [editing, setEditing] = useState<{ readonly typed?: string }>();
  const [isWrong, setIsWrong] = useState(false);
  /** After Escape, Tab leaves the sheet: nobody is caught in it. */
  const isLeaving = useRef(false);
  const row = Math.min(active.row, Math.max(products.length - 1, 0));

  const save = (patches: ReadonlyArray<Patch>) => {
    onTouch(patches.map(({ id }) => id));
    return edit(products, patches);
  };
  const goTo = ({ row: nextRow, column }: Place): boolean => {
    const cell = root.current?.querySelector<HTMLElement>(
      `[data-row="${nextRow}"][data-column="${column}"]`,
    );
    cell?.focus();
    return cell !== null && cell !== undefined;
  };
  const go = (move: Move): boolean => {
    const { column } = active;
    switch (move) {
      case "stay":
        return goTo({ row, column });
      case "down":
        return goTo({ row: row + 1, column }) || goTo({ row, column });
      case "right":
        return goTo({ row, column: column + 1 }) || goTo({ row: row + 1, column: 0 });
      case "left":
        return goTo({ row, column: column - 1 }) || goTo({ row: row - 1, column: ROLES });
    }
  };
  const accept = useStable((product: SheetProduct, column: Column | undefined): boolean => {
    const hint = column && hintFor(product, column);
    if (hint) {
      save([{ id: product.id, ...hint }]);
    }
    return hint !== undefined;
  });
  const finish = useStable((patch: Patch | undefined, move: Move) => {
    setEditing(undefined);
    if (patch) {
      save([patch]);
    }
    go(move);
  });
  const acceptRoles = useStable(onAcceptRoles);

  const onKeyDown = (event: KeyboardEvent) => {
    const { key, metaKey, ctrlKey, altKey, shiftKey } = event;
    const product = products[row];
    const column = COLUMNS[active.column];
    if (editing || !product) {
      return;
    }
    if ((metaKey || ctrlKey) && key === "z") {
      event.preventDefault();
      undo();
      return;
    }
    if (metaKey || ctrlKey || altKey) {
      return;
    }
    const wasLeaving = isLeaving.current;
    isLeaving.current = key === "Escape";
    const arrow = arrowFrom({ row, column: active.column }, key, products.length);
    if (arrow) {
      event.preventDefault();
      goTo(arrow);
      return;
    }
    if (key === "Tab") {
      if (wasLeaving) {
        return;
      }
      if (!shiftKey) {
        accept(product, column);
      }
      if (go(shiftKey ? "left" : "right")) {
        event.preventDefault();
      }
      return;
    }
    if (!column) {
      if (key === "Enter") {
        event.preventDefault();
        if (roles.get(product.odoo_key)?.suggestion) {
          acceptRoles([product.odoo_key]);
        } else {
          void navigate(`/products/${product.id}`);
        }
      }
      return;
    }
    if (key === "Enter") {
      event.preventDefault();
      if (accept(product, column)) {
        go("down");
      } else {
        setEditing({});
      }
    } else if (key === "F2") {
      setEditing({});
    } else if (key === "Delete" || key === "Backspace") {
      event.preventDefault();
      if (cellOf(product, column).state === "own") {
        save([{ id: product.id, [column]: null }]);
      }
    } else if (key.length === 1) {
      event.preventDefault();
      setEditing({ typed: key });
    }
  };

  const onPaste = (event: ClipboardEvent) => {
    if (editing || active.column >= ROLES) {
      return;
    }
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    const { patches, unreadable } = readPaste(
      text,
      products,
      { row, column: active.column },
      brands,
    );
    const description =
      unreadable.length > 0
        ? { description: `Not read: ${listed.format(unreadable.slice(0, 5))}` }
        : undefined;
    if (patches.length === 0) {
      toast.error(`Nothing to fill in “${NAMES[COLUMNS[active.column] ?? "title"]}”`, description);
      return;
    }
    const takeBack = save(patches);
    toast.success(`Filled ${plural(patches.length, "Product")}`, {
      ...description,
      action: { label: "Undo", altText: "Undo the paste", onClick: takeBack },
    });
  };

  const onCopy = (event: ClipboardEvent) => {
    const product = products[row];
    const column = COLUMNS[active.column];
    if (!editing && product && column) {
      event.preventDefault();
      event.clipboardData.setData("text/plain", cellOf(product, column).text);
    }
  };

  const suggested = [...new Set(products.map(({ odoo_key: key }) => key))].filter(
    (key) => roles.get(key)?.suggestion,
  );

  return (
    <>
      <div
        ref={root}
        role="grid"
        aria-label="Information of the Products"
        aria-rowcount={products.length + 1}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onCopy={onCopy}
        className="max-h-[max(20rem,calc(100dvh-17rem))] overflow-auto overscroll-x-contain border-t"
      >
        <div role="row" className={clx(GRID, "bg-ui-bg-base sticky top-0 z-[2] border-b")}>
          {COLUMNS.map((column, index) => (
            <Text
              key={column}
              size="small"
              leading="compact"
              className={clx(CELL, "text-ui-fg-subtle px-3", index === 0 && [FIRST, "pl-6"])}
              asChild
            >
              <div role="columnheader">{NAMES[column]}</div>
            </Text>
          ))}
          <div role="columnheader" className={clx(CELL, "justify-between gap-x-3 pl-3 pr-4")}>
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              Shoppers choose
            </Text>
            {suggested.length > 1 && (
              <AcceptRoles isBusy={isBusy} onClick={() => onAcceptRoles(suggested)}>
                Accept {suggested.length}
              </AcceptRoles>
            )}
          </div>
        </div>
        {products.map((product, index) => (
          <Row
            key={product.id}
            product={product}
            index={index}
            brands={brands}
            roles={roles.get(product.odoo_key)}
            active={index === row ? active.column : undefined}
            editing={index === row ? editing : undefined}
            isWrong={index === row && isWrong}
            isBusy={isBusy}
            onFocus={setActive}
            onOpen={setEditing}
            onAccept={accept}
            onAcceptRoles={acceptRoles}
            onWrong={setIsWrong}
            onFinish={finish}
          />
        ))}
      </div>
      <Legend isWrong={isWrong} />
    </>
  );
}

/** How far each key goes: rows, then columns. */
const STEPS = new Map<string, readonly [down: number, right: number]>([
  ["ArrowUp", [-1, 0]],
  ["ArrowDown", [1, 0]],
  ["ArrowLeft", [0, -1]],
  ["ArrowRight", [0, 1]],
  ["PageUp", [-10, 0]],
  ["PageDown", [10, 0]],
  ["Home", [0, -ROLES]],
  ["End", [0, ROLES]],
]);

const within = (value: number, last: number) => Math.min(Math.max(value, 0), last);

/** Stops at the edges, as a spreadsheet does. */
const arrowFrom = ({ row, column }: Place, key: string, count: number): Place | undefined => {
  const step = STEPS.get(key);
  return step && { row: within(row + step[0], count - 1), column: within(column + step[1], ROLES) };
};

interface RowProps {
  readonly product: SheetProduct;
  readonly index: number;
  readonly brands: ReadonlyArray<SupplierBrandName>;
  readonly roles: RolesInShort | undefined;
  /** The column of the active cell, when it is in this row. */
  readonly active: number | undefined;
  readonly editing: { readonly typed?: string } | undefined;
  readonly isWrong: boolean;
  readonly isBusy: boolean;
  readonly onFocus: (place: Place) => void;
  readonly onOpen: (editing: { readonly typed?: string }) => void;
  readonly onAccept: (product: SheetProduct, column: Column) => void;
  readonly onAcceptRoles: (keys: ReadonlyArray<string>) => void;
  readonly onWrong: (isWrong: boolean) => void;
  readonly onFinish: (patch: Patch | undefined, move: Move) => void;
}

const Row = memo(function Row({
  product,
  index,
  brands,
  roles,
  active,
  editing,
  isWrong,
  isBusy,
  onFocus,
  onOpen,
  onAccept,
  onAcceptRoles,
  onWrong,
  onFinish,
}: RowProps): ReactNode {
  return (
    <div
      role="row"
      aria-rowindex={index + 2}
      className={clx(GRID, "group/row border-b last:border-b-0")}
    >
      {COLUMNS.map((column, place) => {
        const isActive = active === place;
        const { state, text, news } = cellOf(product, column);
        return (
          <div
            key={column}
            role="gridcell"
            tabIndex={isActive || (active === undefined && index === 0 && place === 0) ? 0 : -1}
            data-row={index}
            data-column={place}
            onFocus={({ target, currentTarget }) => {
              if (target === currentTarget) {
                onFocus({ row: index, column: place });
              }
            }}
            onDoubleClick={() => onOpen({})}
            className={clx(
              CELL,
              "group/cell relative cursor-default outline-none",
              "focus:shadow-[inset_0_0_0_2px_var(--border-interactive)] focus-within:shadow-[inset_0_0_0_2px_var(--border-interactive)]",
              place === 0 && FIRST,
              isActive && isWrong && "!shadow-[inset_0_0_0_2px_var(--border-error)]",
            )}
          >
            {isActive && editing ? (
              <Editor
                product={product}
                column={column}
                typed={editing.typed}
                brands={brands}
                onFinish={onFinish}
                onWrong={onWrong}
              />
            ) : (
              <div
                className={clx(
                  "flex min-w-0 flex-1 items-center gap-x-3 px-3",
                  column === "title" && "pl-6",
                )}
              >
                {column === "title" && (
                  <span className="flex shrink-0 max-md:hidden">
                    <Thumbnail src={product.thumbnail} />
                  </span>
                )}
                <Text size="small" leading="compact" className="min-w-0 flex-1" asChild>
                  <div title={text}>
                    <div
                      className={clx(
                        column === "title" ? "max-md:line-clamp-2 md:truncate" : "truncate",
                        COLORS[state],
                        column === "latin_name" && state === "own" && "italic",
                      )}
                    >
                      {text}
                      {state === "hint" && <span className="sr-only">, suggestion</span>}
                    </div>
                    {news && (
                      <div className="text-ui-tag-orange-text txt-compact-xsmall truncate">
                        Odoo: {news}
                      </div>
                    )}
                  </div>
                </Text>
                {state === "hint" && (
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={`Accept ${text}`}
                    onClick={() => onAccept(product, column)}
                    className="text-ui-fg-interactive bg-ui-bg-base hover:bg-ui-bg-base-hover absolute right-1.5 grid size-6 place-items-center rounded opacity-0 group-hover/cell:opacity-100 group-focus/cell:opacity-100"
                  >
                    <CheckMini />
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      <div
        role="gridcell"
        tabIndex={active === ROLES ? 0 : -1}
        data-row={index}
        data-column={ROLES}
        onFocus={({ target, currentTarget }) => {
          if (target === currentTarget) {
            onFocus({ row: index, column: ROLES });
          }
        }}
        className={clx(
          CELL,
          "justify-between gap-x-3 pl-3 pr-4 outline-none focus:shadow-[inset_0_0_0_2px_var(--border-interactive)]",
        )}
      >
        <Link
          to={`/products/${product.id}`}
          tabIndex={-1}
          className="txt-compact-small text-ui-fg-subtle hover:text-ui-fg-base min-w-0 truncate"
          title={roles?.suggestion?.text ?? roles?.choices}
        >
          {roles?.suggestion ? (
            <span className="text-ui-fg-interactive">{roles.suggestion.text}</span>
          ) : (
            roles?.choices || <span className="text-ui-fg-muted">Nothing</span>
          )}
        </Link>
        {roles?.suggestion && (
          <AcceptRoles isInCell isBusy={isBusy} onClick={() => onAcceptRoles([product.odoo_key])}>
            Accept
          </AcceptRoles>
        )}
      </div>
    </div>
  );
});

const AcceptRoles = ({
  isInCell = false,
  isBusy,
  onClick,
  children,
}: {
  /** The keys of the sheet reach the cell, so its button is not one more stop for Tab. */
  isInCell?: boolean;
  isBusy: boolean;
  onClick: () => void;
  children: ReactNode;
}): ReactNode => (
  <button
    type="button"
    tabIndex={isInCell ? -1 : undefined}
    disabled={isBusy}
    onClick={onClick}
    className="txt-compact-small-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover disabled:text-ui-fg-disabled focus-visible:shadow-borders-focus shrink-0 rounded tabular-nums outline-none"
  >
    {children}
  </button>
);

const Legend = ({ isWrong }: { isWrong: boolean }): ReactNode => (
  <div
    aria-live="polite"
    className="txt-compact-small flex flex-wrap justify-between gap-x-6 gap-y-2 border-t px-6 py-3"
  >
    {isWrong ? (
      <span className="text-ui-fg-error">
        Write a number and a unit, such as 100 ml, 1.5 kg or 25 pieces. Escape brings the old value
        back.
      </span>
    ) : (
      <>
        <span className="flex flex-wrap gap-x-4">
          <span className={COLORS.odoo}>From Odoo</span>
          <span className={COLORS.own}>Yours</span>
          <span className={COLORS.hint}>Suggestion from the name</span>
          <span className={COLORS.needed}>Needs you</span>
        </span>
        <span className="text-ui-fg-muted max-lg:hidden">
          Tab accepts and goes right. Enter accepts and goes down. Paste fills a column.
        </span>
      </>
    )}
  </div>
);
