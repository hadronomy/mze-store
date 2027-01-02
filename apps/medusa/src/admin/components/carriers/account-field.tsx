import { Input, Label, Text } from "@medusajs/ui";
import { useId } from "react";
import type { ReactNode } from "react";
import type { AccountDraft } from "../../lib/carriers";
import { formatDateInside } from "../../lib/format";

interface AccountFieldProps {
  readonly field: AccountDraft["fields"][number];
  /** When somebody typed the secrets that the shop has. */
  readonly typedAt: string | undefined;
}

const QUIET_BUTTON =
  "txt-compact-small-plus text-ui-fg-subtle hover:text-ui-fg-base focus-visible:shadow-borders-focus rounded-sm outline-none transition-colors duration-150";

/** One text of an account. A saved secret shows only its age, because nobody can read it again. */
export function AccountField({
  field: { title, isSecret, isKept, value, mistake, isRefused, write, replace, keep },
  typedAt,
}: AccountFieldProps): ReactNode {
  const id = useId();
  const says = useId();

  if (isKept) {
    return (
      <div>
        <Text size="small" weight="plus" leading="compact">
          {title}
        </Text>
        <div
          className="bg-ui-bg-subtle shadow-borders-base aria-[invalid=true]:shadow-borders-error mt-1.5 flex h-7 items-center justify-between gap-x-2 rounded-md px-2"
          aria-invalid={isRefused}
        >
          <Text size="small" leading="compact" className="text-ui-fg-muted truncate">
            {typedAt ? `Saved ${formatDateInside(typedAt)}` : "Saved"}
          </Text>
          <button
            type="button"
            className={QUIET_BUTTON}
            aria-label={`Replace ${title}`}
            onClick={replace}
          >
            Replace
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-baseline justify-between gap-x-2">
        <Label size="small" weight="plus" htmlFor={id}>
          {title}
        </Label>
        {keep && (
          <button
            type="button"
            className={QUIET_BUTTON}
            aria-label={`Keep the saved ${title}`}
            onClick={keep}
          >
            Keep the old one
          </button>
        )}
      </div>
      <Input
        id={id}
        size="small"
        type={isSecret ? "password" : "text"}
        // Chrome offers to save a password of the Operator for anything else.
        autoComplete={isSecret ? "new-password" : "off"}
        data-1p-ignore
        autoCapitalize="off"
        spellCheck={false}
        translate="no"
        // Only a press on “Replace” opens a field with an old value.
        autoFocus={keep !== undefined}
        className="mt-1.5"
        value={value}
        aria-invalid={isRefused || mistake !== undefined}
        aria-describedby={mistake === undefined ? undefined : says}
        onChange={({ target }) => write(target.value)}
      />
      {mistake !== undefined && (
        <Text id={says} size="xsmall" className="text-ui-fg-error mt-1">
          {mistake}
        </Text>
      )}
    </div>
  );
}
