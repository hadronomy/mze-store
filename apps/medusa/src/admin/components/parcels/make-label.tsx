import { Button, clx, Input, Label, Text } from "@medusajs/ui";
import { useEffect, useId, useState } from "react";
import type { ReactNode, Ref, RefObject } from "react";
import { titleOf } from "../../../parcels/known";
import type { NewLabel } from "../../../parcels/schema";
import type { No } from "../../../parcels/types";
import { plural } from "../../lib/format";
import { useLabelPlan } from "../../lib/label-plan";
import type { LabelPlan, Proposed } from "../../lib/label-plan";
import type { Offer } from "../../lib/offers";
import { formatKilos } from "../../lib/weight";
import { PRESS } from "../catalog/motion";
import { CarrierLogo } from "./carrier-logo";
import { CarrierNo } from "./carrier-no";
import { Choice } from "./choice";
import { PaperLine } from "./paper-line";
import { QuietButton } from "./quiet-button";

/** Who brings it. The rule of the shop is the answer already, when there is one. */
function Service({ plan, offers }: { plan: LabelPlan; offers: ReadonlyArray<Offer> }): ReactNode {
  const id = useId();
  const { offer } = plan;
  // Without a proposal it stays open, so that the arrow keys can go through all of them.
  const [isOpen, setIsOpen] = useState(offer === undefined);

  return offer && !isOpen ? (
    <div className="flex items-center justify-between gap-x-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <CarrierLogo carrier={offer.carrier} />
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {offer.service.title}
        </Text>
      </div>
      {offers.length > 1 && (
        <QuietButton label="Change the Carrier" onPress={() => setIsOpen(true)}>
          Change
        </QuietButton>
      )}
    </div>
  ) : (
    <fieldset>
      <legend className="sr-only">Who brings it?</legend>
      <div className="mb-2 flex items-center justify-between gap-x-4">
        <Text size="small" leading="compact" weight="plus" aria-hidden="true">
          Who brings it?
        </Text>
        {offer && <QuietButton onPress={() => setIsOpen(false)}>Done</QuietButton>}
      </div>
      <div className="flex flex-col gap-y-2">
        {offers.map((each) => (
          <Choice
            key={`${each.carrier} ${each.service.code}`}
            name={`${id}-service`}
            label={`${titleOf(each.carrier)}, ${each.service.title}`}
            isChosen={plan.isChosen(each)}
            onChoose={() => plan.choose(each)}
            className="h-9 items-center justify-between gap-x-4 px-3"
          >
            <CarrierLogo carrier={each.carrier} />
            <Text size="small" leading="compact" className="text-ui-fg-subtle truncate">
              {each.service.title}
            </Text>
          </Choice>
        ))}
      </div>
    </fieldset>
  );
}

interface Note {
  readonly tone: string;
  readonly text: string;
}

const noteOf = ({ texts, boxes, offer, isFromProducts }: LabelPlan): Note => {
  const limit = offer?.service.upTo;
  if (texts.some((text, box) => text.trim() !== "" && boxes[box] === undefined)) {
    return {
      tone: "text-ui-fg-error",
      text: "Write it in kilograms, like 1.4. A box weighs up to 100.",
    };
  }
  if (offer && limit && boxes.some((grams) => grams !== undefined && grams > limit.grams)) {
    return {
      tone: "text-ui-tag-orange-text",
      text: `${offer.service.title} takes up to ${formatKilos(limit.grams)} kg in each box.`,
    };
  }

  return {
    tone: "text-ui-fg-subtle",
    text: isFromProducts
      ? "This is the weight of the Products, without the box."
      : "Put the closed box on the scale.",
  };
};

interface WeightsProps {
  readonly plan: LabelPlan;
  readonly ref: Ref<HTMLInputElement>;
}

/** The weight of each box. Most Parcels have one. */
function Weights({ plan, ref }: WeightsProps): ReactNode {
  const id = useId();
  const { texts, offer } = plan;
  const note = noteOf(plan);
  const isAlone = texts.length === 1;
  const most = offer?.service.upTo?.boxes ?? 20;

  return (
    <div>
      <ul className="flex flex-col gap-y-3">
        {texts.map((text, box) => (
          // A box has no name of its own, only its place in the row.
          <li key={box}>
            <Label htmlFor={`${id}-${box}`} size="small" weight="plus" className="mb-1.5 block">
              {isAlone ? "Weight" : `Weight of box ${box + 1}`}
            </Label>
            <div className="flex items-center gap-x-2">
              <div className="w-24">
                <Input
                  {...(box === 0 && { ref })}
                  id={`${id}-${box}`}
                  size="small"
                  autoComplete="off"
                  inputMode="decimal"
                  className="text-right tabular-nums"
                  aria-describedby={`${id}-note`}
                  value={text}
                  onChange={({ target }) => plan.weigh(box, target.value)}
                />
              </div>
              <Text size="small" leading="compact" className="text-ui-fg-subtle flex-1">
                kg
              </Text>
              {isAlone ? (
                most > 1 && <QuietButton onPress={plan.addBox}>Add a box</QuietButton>
              ) : (
                <QuietButton label={`Remove box ${box + 1}`} onPress={() => plan.dropBox(box)}>
                  Remove
                </QuietButton>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-start justify-between gap-x-4">
        <Text
          id={`${id}-note`}
          role="status"
          size="small"
          leading="compact"
          className={clx("text-pretty", note.tone)}
        >
          {note.text}
        </Text>
        {!isAlone && texts.length < most && (
          <QuietButton onPress={plan.addBox}>Add a box</QuietButton>
        )}
      </div>
    </div>
  );
}

interface MakeLabelProps {
  /** The first weight, for a frame that decides where the cursor goes. */
  readonly field: RefObject<HTMLInputElement | null>;
  /** The Order that gives the address. Nothing while an Operator has to choose it. */
  readonly orderId: string | undefined;
  readonly proposal: Proposed | undefined;
  readonly offers: ReadonlyArray<Offer>;
  /** The grams of everything in the box, as the Products say them. */
  readonly weight: number | null;
  readonly isReady?: boolean;
  readonly isLoading: boolean;
  /** What the Carrier said to the last try. */
  readonly no: No | null | undefined;
  readonly onMake: (label: NewLabel) => void;
  /** Something changed, so the last answer says nothing any more. */
  readonly onEdit: () => void;
  /** The ways out, beside the button. */
  readonly children?: ReactNode;
}

/** The weight and Enter: the Carrier makes the label, and it comes out of the printer. */
export function MakeLabel({
  field,
  orderId,
  proposal,
  offers,
  weight,
  isReady = false,
  isLoading,
  no,
  onMake,
  onEdit,
  children,
}: MakeLabelProps): ReactNode {
  const plan = useLabelPlan(offers, proposal, weight);
  const { label } = plan;

  useEffect(() => {
    if (isReady) {
      field.current?.focus({ preventScroll: true });
      field.current?.select();
    }
  }, [isReady, field]);

  return (
    <form
      className="flex flex-col gap-y-4"
      onChange={onEdit}
      onSubmit={(event) => {
        event.preventDefault();
        if (label && orderId && !isLoading) {
          onMake(label);
        } else {
          field.current?.select();
        }
      }}
    >
      <Service plan={plan} offers={offers} />
      <Weights plan={plan} ref={field} />
      {no && plan.offer && <CarrierNo no={no} carrier={plan.offer.carrier} orderId={orderId} />}
      <div className="flex items-center justify-between gap-x-4">
        <div className="flex flex-wrap gap-x-4 gap-y-2">{children}</div>
        <Button
          type="submit"
          size="small"
          className={clx(PRESS, "shrink-0")}
          disabled={!label || !orderId}
          isLoading={isLoading}
        >
          {plan.texts.length === 1
            ? "Print the label"
            : `Print ${plural(plan.texts.length, "label")}`}
        </Button>
      </div>
      <PaperLine carrier={plan.offer?.carrier} />
    </form>
  );
}
