import { Button } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { SaidLabel } from "../../../parcels/schema";
import { EMPTY, labelOf } from "../../lib/label-draft";
import { useParcelChange } from "../../lib/parcels";
import { PRESS } from "../catalog/motion";
import { Only } from "../only";
import { LabelField } from "./label-field";

interface PackFormProps {
  readonly orderId: string;
  /** The field is ready for the scanner as soon as the form appears. */
  readonly isReady?: boolean;
  readonly onPacked?: () => void;
  /** What else an Operator can do, beside the button. */
  readonly children?: ReactNode;
}

/** Closes the box of an Order. A scanner ends with Enter, so one scan is enough. */
export function PackForm({
  orderId,
  isReady = false,
  onPacked,
  children,
}: PackFormProps): ReactNode {
  const field = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(EMPTY);
  const change = useParcelChange();
  const label = labelOf(draft);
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
          if (label) {
            pack(label);
          }
        }}
      >
        <LabelField ref={field} draft={draft} onChange={setDraft} />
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
