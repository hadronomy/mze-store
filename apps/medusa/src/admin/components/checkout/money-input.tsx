import { Input, Text, clx } from "@medusajs/ui";
import { useState } from "react";
import type { ReactNode } from "react";
import { formatAmount, isSymbolFirst } from "../../lib/format";

interface MoneyInputProps {
  /** For screen readers. The column says it for everybody else. */
  readonly label: string;
  readonly value: number | null;
  /** `null` only when the field can be empty. */
  readonly onChange: (value: number | null) => void;
  /** Shows while the field is empty, and makes it optional. */
  readonly empty?: string;
  /** Below its name, and not in a column of prices. */
  readonly isAlone?: boolean;
}

/** Reads “5”, “5.5” and “5,50”. Anything else is no price. */
const priceIn = (text: string): number | undefined =>
  /^\d{1,5}(?:[.,]\d{0,2})?$/u.test(text.trim())
    ? Number(text.trim().replace(",", "."))
    : undefined;

/**
 * A price in euros. The page follows each key, and a text that is no price
 * changes nothing: the field goes back to the last good one.
 */
export function MoneyInput({
  label,
  value,
  onChange,
  empty,
  isAlone = false,
}: MoneyInputProps): ReactNode {
  const [typed, setTyped] = useState<string>();
  const isWrong =
    typed !== undefined &&
    priceIn(typed) === undefined &&
    !(empty !== undefined && typed.trim() === "");

  return (
    <div className="relative">
      <Input
        size="small"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        aria-invalid={isWrong}
        placeholder={empty}
        className={clx("tabular-nums", isSymbolFirst ? "pl-7" : "pr-7", !isAlone && "text-right")}
        value={typed ?? (value === null ? "" : formatAmount(value))}
        onFocus={({ target }) => target.select()}
        onChange={({ target: { value: text } }) => {
          setTyped(text);
          const price = priceIn(text);
          if (price !== undefined) {
            onChange(price);
          } else if (empty !== undefined && text.trim() === "") {
            onChange(null);
          }
        }}
        onBlur={() => setTyped(undefined)}
      />
      <Text
        size="small"
        className={clx(
          "text-ui-fg-muted pointer-events-none absolute inset-y-0 flex items-center",
          isSymbolFirst ? "left-2.5" : "right-2.5",
        )}
      >
        €
      </Text>
    </div>
  );
}
