import { Button } from "@medusajs/ui";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { SaidLabel } from "../../../parcels/schema";
import { useLabelDraft } from "../../lib/label-draft";
import { useParcelChange } from "../../lib/parcels";
import { PRESS } from "../catalog/motion";
import { Only } from "../only";
import { LabelField } from "./label-field";

interface PackFormProps {
  readonly orderId: string;
  /** The postal code of the address. */
  readonly goesTo: string;
  /** The field is ready for the scanner as soon as the form appears. */
  readonly isReady?: boolean;
  readonly onPacked?: () => void;
  /** What else an Operator can do, beside the button. */
  readonly children?: ReactNode;
}

/** Closes the box of an Order. A scanner ends with Enter, so one scan is enough. */
export function PackForm({
  orderId,
  goesTo,
  isReady = false,
  onPacked,
  children,
}: PackFormProps): ReactNode {
  const field = useRef<HTMLInputElement>(null);
  const draft = useLabelDraft(goesTo);
  const change = useParcelChange();
  const { label, isElsewhere } = draft;
  const pack = (said: SaidLabel | null) => {
    if (!change.isPending) {
      change.mutate(
        { does: "pack", orderId, label: said },
        { onSuccess: onPacked, onError: () => field.current?.select() },
      );
    }
  };

  useEffect(() => {
    if (isReady) {
      field.current?.focus({ preventScroll: true });
    }
  }, [isReady]);

  return (
    <Only can="orders.prepare">
      <form
        className="flex flex-col gap-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          // Some scanners send Enter twice. The second one meets an empty field, and must not pack
          // the next Order.
          if (label && !isElsewhere) {
            pack(label);
          } else {
            // The next scan takes the place of this one.
            field.current?.select();
          }
        }}
      >
        <LabelField ref={field} draft={draft} />
        <div className="flex items-center justify-between gap-x-4">
          <div>{children}</div>
          {draft.text.trim() === "" ? (
            <Button
              type="button"
              size="small"
              variant="secondary"
              className={PRESS}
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
              disabled={!label}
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
