import { Button, Drawer, Text } from "@medusajs/ui";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ParcelToSend } from "../../../parcels/types";
import { EMPTY, labelOf } from "../../lib/label-draft";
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
  const [draft, setDraft] = useState(EMPTY);
  const field = useRef<HTMLInputElement>(null);
  const change = useParcelChange();
  const label = labelOf(draft);
  const close = () => {
    setDraft(EMPTY);
    onClose();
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
            if (label && !change.isPending) {
              change.mutate({ does: "label", parcelId: parcel.id, label }, { onSuccess: close });
            }
          }}
        >
          <Drawer.Header>
            <Drawer.Title>{parcel.label ? "Change the number" : "Add the number"}</Drawer.Title>
            <Drawer.Description>
              Order {parcel.order_number}, {parcel.receiver.name}
            </Drawer.Description>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-y-6">
            {parcel.label && (
              <div className="flex items-center gap-x-4">
                <LabelLine label={parcel.label} />
              </div>
            )}
            <LabelField ref={field} draft={draft} onChange={setDraft} />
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
            <Button
              type="submit"
              size="small"
              className={PRESS}
              disabled={!label}
              isLoading={change.isPending}
            >
              Save
            </Button>
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  );
}
