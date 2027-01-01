import { Hint, Input, Label } from "@medusajs/ui";
import { format, parse } from "@mze-store/catalog/content";
import { useId } from "react";
import type { ReactNode } from "react";

/** What an Operator typed, and the content that it says. An empty text says that there is none. */
export const contentOf = (typed: string) => {
  const content = parse(typed) ?? null;
  return { content, isReadable: content !== null || typed.trim() === "" };
};

/** A content as an Operator writes it: “100 ml”, “1,5 l”, “25 bags”. */
export function ContentField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}): ReactNode {
  const id = useId();
  const { content, isReadable } = contentOf(value);
  const read = content && format(content);

  return (
    <div>
      <Label size="small" weight="plus" htmlFor={id}>
        Content
      </Label>
      <Input
        id={id}
        size="small"
        autoComplete="off"
        placeholder="100 ml"
        aria-invalid={!isReadable}
        aria-describedby={`${id}-hint`}
        className="mt-1.5"
        value={value}
        onChange={({ target }) => onChange(target.value)}
      />
      <Hint id={`${id}-hint`} className="mt-1.5" variant={isReadable ? "info" : "error"}>
        {isReadable
          ? read && read !== value.trim()
            ? `That is ${read}.`
            : "Millilitres, grams or pieces. A Shopper sees the price for 100 ml from this."
          : "Write a number and a unit, such as 100 ml, 1.5 kg or 25 pieces."}
      </Hint>
    </div>
  );
}
