import { Button, Text } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { SaidLabel } from "../../../parcels/schema";
import { weightOf } from "../../lib/box";
import type { Box } from "../../lib/box";
import { useLabelDraft } from "../../lib/label-draft";
import { useOffers } from "../../lib/offers";
import { useParcelChange } from "../../lib/parcels";
import { PRESS } from "../catalog/motion";
import { Only } from "../only";
import { CarrierLogo } from "./carrier-logo";
import { LabelField } from "./label-field";
import { MakeLabel } from "./make-label";
import { QuietButton } from "./quiet-button";

interface PackFormProps {
  readonly box: Box;
  /** The field is ready for the scale or the scanner as soon as the form appears. */
  readonly isReady?: boolean;
  /** What else an Operator can do, beside the button. */
  readonly children?: ReactNode;
}

interface StickerProps extends PackFormProps {
  readonly change: ReturnType<typeof useParcelChange>;
}

/** Closes a box that has a sticker already. A scanner ends with Enter, so one scan is enough. */
function PackWithSticker({
  box: { orderIds, addressed },
  isReady = false,
  change,
  children,
}: StickerProps): ReactNode {
  const field = useRef<HTMLInputElement>(null);
  const draft = useLabelDraft(addressed);
  const { label, isElsewhere } = draft;
  const pack = (said: SaidLabel | null) => {
    if (orderIds && !change.isPending) {
      change.mutate(
        { does: "pack", orderIds, label: said },
        { onError: () => field.current?.select() },
      );
    }
  };

  const inside = orderIds?.join();
  useEffect(() => {
    if (isReady) {
      field.current?.focus({ preventScroll: true });
    }
    // Each press on the box takes the cursor away, and the next thing is always a scan.
  }, [isReady, inside]);

  return (
    <form
      className="flex flex-col gap-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        // Some scanners send Enter twice. The second one meets an empty field, and must not pack
        // the next Order.
        if (label && orderIds && !isElsewhere) {
          pack(label);
        } else {
          // The next scan takes the place of this one.
          field.current?.select();
        }
      }}
    >
      {addressed?.proposal && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            Send it with
          </Text>
          <CarrierLogo carrier={addressed.proposal.carrier} />
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {addressed.proposal.service}
          </Text>
        </div>
      )}
      <LabelField ref={field} draft={draft} />
      <div className="flex items-center justify-between gap-x-4">
        <div className="flex flex-wrap gap-x-4 gap-y-2">{children}</div>
        {draft.text.trim() === "" ? (
          <Button
            type="button"
            size="small"
            variant="secondary"
            className={PRESS}
            disabled={!orderIds}
            isLoading={change.isPending}
            onClick={() => pack(null)}
          >
            Packed, without a number
          </Button>
        ) : label && isElsewhere ? (
          <Button
            type="button"
            size="small"
            variant="secondary"
            className={PRESS}
            isLoading={change.isPending}
            onClick={() => pack(label)}
          >
            Packed, it is the right box
          </Button>
        ) : (
          <Button
            type="submit"
            size="small"
            className={PRESS}
            disabled={!label || !orderIds}
            isLoading={change.isPending}
          >
            Packed
          </Button>
        )}
      </div>
    </form>
  );
}

/** Closes the box: with a label that the Carrier makes now, or with the sticker that is on it. */
export function PackForm({ box, isReady = false, children }: PackFormProps): ReactNode {
  const { orders, addressed, orderIds } = box;
  const weight = useRef<HTMLInputElement>(null);
  const [hasSticker, setHasSticker] = useState(false);
  const change = useParcelChange();
  const { isPending, offers, needsPapers } = useOffers(addressed);
  const canMake = offers.length > 0;
  if (isPending) {
    return null;
  }

  return (
    <Only can="orders.prepare">
      {canMake && !hasSticker ? (
        <MakeLabel
          field={weight}
          orderId={orderIds?.[0]}
          proposal={addressed?.proposal ?? undefined}
          offers={offers}
          weight={weightOf(orders)}
          isReady={isReady}
          isLoading={change.isPending}
          no={change.data?.no}
          onEdit={change.reset}
          onMake={(label) => orderIds && change.mutate({ does: "pack", orderIds, label })}
        >
          <QuietButton onPress={() => setHasSticker(true)}>I have a sticker already</QuietButton>
          {children}
        </MakeLabel>
      ) : (
        <div className="flex flex-col gap-y-4">
          {needsPapers && (
            <Text size="small" className="text-ui-fg-subtle text-pretty">
              This Parcel needs customs papers, and the shop cannot make them yet. Make its label on
              the page of the Carrier.
            </Text>
          )}
          <PackWithSticker box={box} isReady={isReady || hasSticker} change={change}>
            {canMake && (
              <QuietButton onPress={() => setHasSticker(false)}>Print a label</QuietButton>
            )}
            {children}
          </PackWithSticker>
        </div>
      )}
    </Only>
  );
}
