import { clx, Input, Label, Text } from "@medusajs/ui";
import { useId, useState } from "react";
import type { Ref, ReactNode } from "react";
import { titleOf } from "../../../parcels/known";
import type { LabelDraft } from "../../lib/label-draft";
import { CarrierLogo } from "./carrier-logo";
import { spaced } from "./parcel-number";

interface LabelFieldProps {
  readonly draft: LabelDraft;
  readonly ref?: Ref<HTMLInputElement>;
}

/**
 * The number of the sticker. It takes what a hand scanner types and the link of the page, and the
 * logo shows who brings the Parcel before anybody presses a button.
 */
export function LabelField({ draft, ref }: LabelFieldProps): ReactNode {
  const id = useId();
  const [openFor, setOpenFor] = useState<string>();
  const { text, reading, found } = draft;
  const canBeAnother = reading.found.length > (reading._tag === "Sure" ? 1 : 0);
  const isOpen = reading._tag === "Open" || (canBeAnother && openFor === text);
  const note = noteOf(draft);

  return (
    <div>
      <div className="mb-1.5 flex min-h-5 items-center justify-between gap-x-4">
        <Label htmlFor={id} size="small" weight="plus">
          Number on the sticker
        </Label>
        {found && !isOpen && <CarrierLogo carrier={found.carrier} />}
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
        value={text}
        onChange={({ target }) => draft.write(target.value)}
      />
      {isOpen && (
        <div role="radiogroup" aria-label="Who brings it" className="mt-2 flex flex-wrap gap-2">
          {reading.found.map(({ carrier }) => (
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
                checked={carrier === found?.carrier}
                onChange={() => draft.choose(carrier)}
                className="sr-only"
              />
              <CarrierLogo carrier={carrier} />
            </label>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-start justify-between gap-x-4">
        <Text
          id={`${id}-note`}
          role="status"
          size="small"
          leading="compact"
          className={clx("text-pretty tabular-nums", TONES[note.tone])}
        >
          {note.text}
        </Text>
        {canBeAnother && !isOpen && (
          <button
            type="button"
            className="txt-compact-small-plus text-ui-fg-subtle hover:text-ui-fg-base focus-visible:shadow-borders-focus shrink-0 rounded outline-none"
            onClick={() => setOpenFor(text)}
          >
            Another Carrier
          </button>
        )}
      </div>
    </div>
  );
}

const TONES = {
  plain: "text-ui-fg-subtle",
  careful: "text-ui-tag-orange-text",
  wrong: "text-ui-fg-error",
} as const;

interface Note {
  readonly tone: keyof typeof TONES;
  readonly text: string;
}

const noteOf = ({ text, reading, found, isChosen, isElsewhere, goesTo }: LabelDraft): Note => {
  if (text.trim() === "") {
    return { tone: "plain", text: "Without a number, the Shopper cannot follow the Parcel." };
  }
  if (found?.to && isElsewhere) {
    return {
      tone: "careful",
      text: `This sticker goes to ${found.to}, and this Order goes to ${goesTo}. Is it the right box?`,
    };
  }
  if (found?.box) {
    return {
      tone: "plain",
      text: `Parcel ${spaced(found.number)}, box ${Number(found.box)}, to ${found.to}.`,
    };
  }
  if (found && !isChosen && reading._tag === "Sure" && reading.because === "habit") {
    return {
      tone: "plain",
      text: `${titleOf(found.carrier)}, because the shop sends most of its Parcels with it.`,
    };
  }
  if (found) {
    return { tone: "plain", text: "The Shopper gets the link when the Carrier takes it." };
  }

  switch (reading._tag) {
    case "Almost":
      return {
        tone: "wrong",
        text: `Almost ${titleOf(reading.carrier)}, but one digit is wrong. Scan it again.`,
      };
    case "Unknown":
      return { tone: "wrong", text: "No Carrier of the shop writes a number like this." };
    default: {
      const [one, another] = reading.found;

      return {
        tone: "plain",
        text:
          one && !another
            ? `Only ${titleOf(one.carrier)} can count like this. Choose it when it is on the sticker.`
            : "More than one Carrier counts like this. Choose the one on the sticker.",
      };
    }
  }
};
