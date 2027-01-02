import { clx, Text } from "@medusajs/ui";
import { Labels } from "@mze-store/carriers";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { titleOf } from "../../../parcels/known";
import type { CarrierId } from "../../../parcels/known";
import type { Sheet } from "../../../parcels/schema";
import { putSheet, useSheet } from "../../lib/paper";
import { fitFor } from "../../lib/print";
import { QuietButton } from "./quiet-button";

const NAMES: Readonly<Record<Sheet["paper"], string>> = {
  label: "Label printer",
  "a4-of-3": "A4, 3 stickers",
  "a4-of-2": "A4, 2 stickers",
  a4: "Plain A4",
};

/** What a person says of the paper in the printer. The place matters only on a sheet of stickers. */
const sentenceOf = ({ paper, place }: Sheet): string =>
  Labels.places[paper] > 1
    ? `${NAMES[paper]}. The next one is sticker ${place + 1}.`
    : NAMES[paper];

/** The lines of an address and a barcode, small enough that nobody tries to read them. */
const Ink = (): ReactNode => (
  <svg viewBox="0 0 40 20" className="h-full max-h-5 w-full max-w-10" aria-hidden="true">
    <path
      d="M2 3h16M2 7h11M24 2v9M27 2v9M29 2v9M33 2v9M36 2v9M38 2v9M2 17h36"
      stroke="currentColor"
      strokeWidth="1.25"
    />
  </svg>
);

interface DrawingProps {
  readonly name: string;
  readonly paper: Sheet["paper"];
  readonly sheet: Sheet;
}

/** The paper itself. Each place on it is a button, and the stickers before the chosen one are gone. */
const Drawing = ({ name, paper, sheet }: DrawingProps): ReactNode => {
  const isHere = sheet.paper === paper;
  const places = Array.from({ length: Labels.places[paper] }, (_, place) => place);

  return (
    <div className="flex flex-col items-center gap-y-2">
      <div
        className={clx(
          "bg-ui-bg-field shadow-borders-base flex h-24 flex-col rounded-sm p-1",
          paper === "label" ? "w-16" : "w-[68px]",
        )}
      >
        {places.map((place) => {
          const isChosen = isHere && sheet.place === place;
          const isGone = isHere && place < sheet.place;

          return (
            <label
              key={place}
              className={clx(
                "flex flex-1 cursor-pointer items-center justify-center rounded-[2px] border px-1.5",
                "has-[:focus-visible]:shadow-borders-focus",
                isChosen
                  ? "border-ui-border-interactive text-ui-fg-interactive"
                  : isGone
                    ? "border-transparent text-transparent"
                    : "text-ui-fg-disabled hover:text-ui-fg-muted border-dashed",
              )}
            >
              <input
                type="radio"
                name={name}
                checked={isChosen}
                onChange={() => putSheet({ paper, place })}
                aria-label={
                  places.length > 1 ? `${NAMES[paper]}, sticker ${place + 1}` : NAMES[paper]
                }
                className="sr-only"
              />
              <Ink />
            </label>
          );
        })}
      </div>
      <Text
        size="xsmall"
        leading="compact"
        className={clx("text-center", isHere ? "text-ui-fg-base" : "text-ui-fg-subtle")}
      >
        {NAMES[paper]}
      </Text>
    </div>
  );
};

/** What is in the printer of this computer. */
export function PaperLine({ carrier }: { carrier: CarrierId | undefined }): ReactNode {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const sheet = useSheet();
  const fitted = carrier && fitFor(carrier, sheet);

  return (
    <div className="flex flex-col gap-y-3">
      <div className="flex items-center justify-between gap-x-4">
        <Text size="small" leading="compact" className="text-ui-fg-subtle text-pretty">
          {carrier && fitted && fitted.paper !== sheet.paper
            ? `${titleOf(carrier)} has no such stickers. It prints on ${fitted.paper === "a4" ? "plain A4" : NAMES[fitted.paper]}.`
            : sentenceOf(sheet)}
        </Text>
        <QuietButton
          label={isOpen ? "Close the paper" : "Change the paper"}
          onPress={() => setIsOpen(!isOpen)}
        >
          {isOpen ? "Done" : "Change"}
        </QuietButton>
      </div>
      {isOpen && (
        <fieldset>
          <legend className="sr-only">What is in the printer of this computer</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {(["label", "a4-of-3", "a4-of-2", "a4"] as const).map((paper) => (
              <Drawing key={paper} name={`${id}-paper`} paper={paper} sheet={sheet} />
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
