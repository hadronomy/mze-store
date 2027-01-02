import { clx, Input, Label, Text } from "@medusajs/ui";
import { useId } from "react";
import type { Ref, ReactNode } from "react";
import { Known, titleOf } from "../../../parcels/known";
import { choose, draftOf, labelOf } from "../../lib/label-draft";
import type { Draft } from "../../lib/label-draft";
import { CarrierLogo } from "./carrier-logo";

interface LabelFieldProps {
  readonly draft: Draft;
  readonly onChange: (draft: Draft) => void;
  readonly ref?: Ref<HTMLInputElement>;
}

/**
 * The number of the sticker. It takes what a hand scanner types and the link of the page, and the
 * logo shows who brings the Parcel before anybody presses a button.
 */
export function LabelField({ draft, onChange, ref }: LabelFieldProps): ReactNode {
  const id = useId();
  const found = Known.recognise(draft.text);
  const label = labelOf(draft);
  const isUnknown = draft.text.trim() !== "" && found.length === 0;

  return (
    <div>
      <div className="mb-1.5 flex min-h-5 items-center justify-between gap-x-4">
        <Label htmlFor={id} size="small" weight="plus">
          Number on the sticker
        </Label>
        {label && found.length === 1 && <CarrierLogo carrier={label.carrier} />}
      </div>
      <Input
        ref={ref}
        id={id}
        size="small"
        autoComplete="off"
        spellCheck={false}
        placeholder="Scan it, or paste the number or the link"
        className="tabular-nums"
        aria-describedby={`${id}-note`}
        value={draft.text}
        onChange={({ target }) => onChange(draftOf(target.value))}
      />
      {found.length > 1 && (
        <div role="radiogroup" aria-label="Who brings it" className="mt-2 flex flex-wrap gap-2">
          {found.map(({ carrier, number }) => (
            <label
              key={carrier}
              className={clx(
                "shadow-borders-base flex h-9 cursor-pointer items-center rounded-md px-3 transition-shadow duration-150",
                "has-[:checked]:shadow-borders-interactive-with-active has-[:focus-visible]:shadow-borders-focus",
              )}
            >
              <input
                type="radio"
                name={`${id}-carrier`}
                aria-label={titleOf(carrier)}
                checked={carrier === draft.choice}
                onChange={() => onChange(choose(draft, { carrier, number }))}
                className="sr-only"
              />
              <CarrierLogo carrier={carrier} />
            </label>
          ))}
        </div>
      )}
      <Text
        id={`${id}-note`}
        size="small"
        leading="compact"
        className={clx("mt-2 text-pretty", isUnknown ? "text-ui-fg-error" : "text-ui-fg-subtle")}
      >
        {noteOf(draft, found.length)}
      </Text>
    </div>
  );
}

const noteOf = ({ text, choice, isGuess = false }: Draft, candidates: number) => {
  if (text.trim() === "") {
    return "Without a number, the Shopper cannot follow the Parcel.";
  }
  if (candidates === 0) {
    return "No Carrier of the shop writes a number like this.";
  }
  if (candidates > 1 && !choice) {
    return "More than one Carrier counts like this. Choose the one on the sticker.";
  }

  return choice && isGuess
    ? `${titleOf(choice)}, as the last time for a number like this.`
    : "The Shopper gets the link when the Carrier takes it.";
};
