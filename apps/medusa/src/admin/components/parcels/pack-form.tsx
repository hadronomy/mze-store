import { Button, Text } from "@medusajs/ui";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { SaidLabel } from "../../../parcels/schema";
import type { Box } from "../../lib/box";
import { useLabelDraft } from "../../lib/label-draft";
import { useParcelChange } from "../../lib/parcels";
import { PRESS } from "../catalog/motion";
import { Only } from "../only";
import { CarrierLogo } from "./carrier-logo";
import { LabelField } from "./label-field";

interface PackFormProps {
  readonly box: Box;
  /** The field is ready for the scanner as soon as the form appears. */
  readonly isReady?: boolean;
  readonly onPacked?: () => void;
  /** What else an Operator can do, beside the button. */
  readonly children?: ReactNode;
}

/** Closes the box. A scanner ends with Enter, so one scan is enough. */
export function PackForm({
  box: { orderIds, addressed },
  isReady = false,
  onPacked,
  children,
}: PackFormProps): ReactNode {
  const field = useRef<HTMLInputElement>(null);
  const draft = useLabelDraft(addressed);
  const change = useParcelChange();
  const { label, isElsewhere } = draft;
  const pack = (said: SaidLabel | null) => {
    if (orderIds && !change.isPending) {
      change.mutate(
        { does: "pack", orderIds, label: said },
        { onSuccess: onPacked, onError: () => field.current?.select() },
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
    <Only can="orders.prepare">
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
          <div>{children}</div>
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
    </Only>
  );
}
