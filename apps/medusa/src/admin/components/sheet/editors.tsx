import { Kind } from "@mze-store/catalog/content";
import { useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import type { SheetProduct, SupplierBrandName } from "../../../api/admin/catalog/types";
import { KIND_NAMES } from "../../lib/information";
import { cellOf, readCell } from "../../lib/sheet";
import type { Column, Patch } from "../../lib/sheet";
import { Pick } from "../information/pick";

/** Where the sheet goes after a cell. */
export type Move = "down" | "right" | "left" | "stay";

const KINDS = Kind.literals.map((id) => ({ id, name: KIND_NAMES[id] }));
const MOVES = new Map<string, Move>([
  ["Enter", "down"],
  ["Tab", "right"],
  ["Escape", "stay"],
]);
const moveOf = ({ key, shiftKey }: KeyboardEvent): Move | undefined =>
  key === "Tab" && shiftKey ? "left" : MOVES.get(key);

interface EditorProps {
  readonly product: SheetProduct;
  readonly column: Column;
  /** What the Operator typed to open the cell. Absent when they want to change its text. */
  readonly typed: string | undefined;
  readonly brands: ReadonlyArray<SupplierBrandName>;
  /** Without a patch the cell stays as it was. */
  readonly onFinish: (patch: Patch | undefined, move: Move) => void;
  readonly onWrong: (isWrong: boolean) => void;
}

export const Editor = (props: EditorProps): ReactNode =>
  props.column === "supplier_brand" || props.column === "kind" ? (
    <ListEditor {...props} />
  ) : (
    <TextEditor {...props} />
  );

function TextEditor({ product, column, typed, brands, onFinish, onWrong }: EditorProps): ReactNode {
  const { state, text: shown } = cellOf(product, column);
  const before = state === "own" || state === "odoo" ? shown : "";
  const [text, setText] = useState(typed ?? before);
  const [isWrong, setIsWrong] = useState(false);
  // The focus leaves the field after each end, and that must not save a second time.
  const isOver = useRef(false);

  const end = (patch: Patch | undefined, move: Move) => {
    if (!isOver.current) {
      isOver.current = true;
      onWrong(false);
      onFinish(patch, move);
    }
  };
  const save = (move: Move) => {
    const value = text.trim() === before ? {} : readCell(column, text, brands);
    if (value) {
      end(Object.keys(value).length === 0 ? undefined : { id: product.id, ...value }, move);
      return true;
    }
    setIsWrong(true);
    onWrong(true);
    return false;
  };

  return (
    <input
      autoFocus
      aria-label="Value"
      aria-invalid={isWrong}
      autoComplete="off"
      value={text}
      onChange={({ target }) => {
        setText(target.value);
        setIsWrong(false);
        onWrong(false);
      }}
      onKeyDown={(event) => {
        const move = moveOf(event);
        if (!move || event.nativeEvent.isComposing) {
          return;
        }
        event.preventDefault();
        if (event.key === "Escape") {
          end(undefined, "stay");
        } else {
          save(move);
        }
      }}
      onBlur={() => {
        if (!isOver.current && !save("stay")) {
          end(undefined, "stay");
        }
      }}
      className="txt-compact-small text-ui-fg-base size-full bg-transparent px-3 outline-none"
    />
  );
}

function ListEditor({ product, column, typed, brands, onFinish }: EditorProps): ReactNode {
  const isOver = useRef(false);
  const move = useRef<Move>("down");
  const end = (patch: Patch | undefined, next: Move) => {
    if (!isOver.current) {
      isOver.current = true;
      onFinish(patch, next);
    }
  };
  const isKind = column === "kind";

  return (
    <div
      className="size-full"
      onKeyDownCapture={(event) => {
        move.current = moveOf(event) ?? "down";
      }}
      onKeyDown={(event) => {
        if (event.key === "Tab" || event.key === "Escape") {
          event.preventDefault();
          end(undefined, move.current);
        }
      }}
      onBlur={({ currentTarget, relatedTarget }) => {
        // The list is a part of the cell, but not inside it on the page.
        if (relatedTarget && !currentTarget.contains(relatedTarget)) {
          const isList = relatedTarget.closest("[role=listbox]") !== null;
          if (!isList) {
            end(undefined, "stay");
          }
        }
      }}
    >
      <Pick
        label={isKind ? "Kind" : "Supplier Brand"}
        options={isKind ? KINDS : brands}
        value={isKind ? product.kind : (product.supplier_brand?.id ?? null)}
        placeholder=""
        nothing={isKind ? "Not a kind." : "Not in the list of Odoo."}
        start={typed ?? ""}
        onChange={(id) => {
          const brand = brands.find((one) => one.id === id);
          const kind = Kind.literals.find((one) => one === id);
          const value = isKind
            ? { kind: kind ?? null }
            : { supplier_brand: brand ? { id: brand.id, name: brand.name } : null };
          end({ id: product.id, ...value }, move.current);
        }}
      />
    </div>
  );
}
