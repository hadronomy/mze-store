import { Input, Label } from "@medusajs/ui";
import { useId } from "react";
import type { ReactNode } from "react";

interface FieldProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Lets another part of the page bring the Operator here. */
  readonly id?: string;
  readonly isNumber?: boolean;
  /** What the field is while it is empty. */
  readonly placeholder?: string;
  readonly className?: string;
}

/** A short text with its name above. */
export function Field({
  label,
  value,
  onChange,
  id,
  isNumber = false,
  placeholder,
  className,
}: FieldProps): ReactNode {
  const own = useId();

  return (
    <div className={className}>
      <Label size="small" weight="plus" htmlFor={id ?? own}>
        {label}
      </Label>
      <Input
        id={id ?? own}
        size="small"
        autoComplete="off"
        inputMode={isNumber ? "numeric" : "text"}
        placeholder={placeholder}
        className="mt-1.5"
        value={value}
        onChange={({ target }) => onChange(target.value)}
      />
    </div>
  );
}
