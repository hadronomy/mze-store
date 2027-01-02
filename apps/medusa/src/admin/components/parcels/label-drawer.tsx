import { Button, Drawer, Text } from "@medusajs/ui";
import { useRef } from "react";
import type { ReactNode } from "react";
import type { ParcelToSend } from "../../../parcels/types";
import { ordersIn } from "../../lib/format";
import { useLabelDraft } from "../../lib/label-draft";
import { useParcelChange } from "../../lib/parcels";
import { PRESS } from "../catalog/motion";
import { LabelField } from "./label-field";
import { LabelLine } from "./label-line";

interface LabelDrawerProps {
  readonly parcel: ParcelToSend;
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

/** Gives a Parcel its number, or a better one. */
export function LabelDrawer({ parcel, isOpen, onClose }: LabelDrawerProps): ReactNode {
  const draft = useLabelDraft(parcel.receiver.postal_code);
  const field = useRef<HTMLInputElement>(null);
  const change = useParcelChange();
  const { label, isElsewhere } = draft;
  const close = () => {
    draft.write("");
    onClose();
  };

  const save = () => {
    if (label && !change.isPending) {
      change.mutate({ does: "label", id: parcel.id, label }, { onSuccess: close });
    }
  };

  return (
    <Drawer open={isOpen} onOpenChange={(open) => !open && close()}>
      <Drawer.Content
        onOpenAutoFocus={(event) => {
          // A scanner types where the cursor is.
          event.preventDefault();
          field.current?.focus();
        }}
      >
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (label && !isElsewhere) {
              save();
            } else {
              // The next scan takes the place of this one.
              field.current?.select();
            }
          }}
        >
          <Drawer.Header>
            <Drawer.Title>{parcel.label ? "Change the number" : "Add the number"}</Drawer.Title>
            <Drawer.Description>
              {ordersIn(parcel.orders.map((order) => order.order_number))}, {parcel.receiver.name}
            </Drawer.Description>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-y-6">
            {parcel.label && (
              <div className="flex items-center gap-x-4">
                <LabelLine label={parcel.label} />
              </div>
            )}
            <LabelField ref={field} draft={draft} />
            {parcel.taken_at && (
              <Text size="small" className="text-ui-fg-subtle text-pretty">
                The Shopper has the email already. To give them the new link, send it again from the
                page of the Order.
              </Text>
            )}
          </Drawer.Body>
          <Drawer.Footer>
            <Button type="button" size="small" variant="secondary" onClick={close}>
              Cancel
            </Button>
            {isElsewhere ? (
              <Button
                type="button"
                size="small"
                variant="secondary"
                className={PRESS}
                isLoading={change.isPending}
                onClick={save}
              >
                Save, it is the right box
              </Button>
            ) : (
              <Button
                type="submit"
                size="small"
                className={PRESS}
                disabled={!label}
                isLoading={change.isPending}
              >
                Save
              </Button>
            )}
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  );
}
