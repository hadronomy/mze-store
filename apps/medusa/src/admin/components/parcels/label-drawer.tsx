import { Button, clx, Drawer, Text } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { canCancel, titleOf } from "../../../parcels/known";
import type { Label as LabelOfParcel, ParcelToSend } from "../../../parcels/types";
import { ordersIn } from "../../lib/format";
import { useLabelDraft } from "../../lib/label-draft";
import type { Proposed } from "../../lib/label-plan";
import { useOffers } from "../../lib/offers";
import { useParcelChange } from "../../lib/parcels";
import { PRESS } from "../catalog/motion";
import { LabelField } from "./label-field";
import { LabelLine } from "./label-line";
import { MakeLabel } from "./make-label";
import { QuietButton } from "./quiet-button";

interface LabelDrawerProps {
  readonly parcel: ParcelToSend;
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

interface StickerProps {
  readonly field: RefObject<HTMLInputElement | null>;
  readonly parcel: ParcelToSend;
  readonly change: ReturnType<typeof useParcelChange>;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}

/** The number of a sticker that a person brought. */
function Sticker({ field, parcel, change, onClose, children }: StickerProps): ReactNode {
  const draft = useLabelDraft(parcel);
  const { label, isElsewhere } = draft;
  const save = () => {
    if (label && !change.isPending) {
      change.mutate({ does: "label", id: parcel.id, label }, { onSuccess: onClose });
    }
  };

  useEffect(() => {
    // For the change from a new label to this one, while the drawer is open.
    field.current?.focus();
  }, [field]);

  return (
    <form
      className="flex flex-col gap-y-4"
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
      <LabelField ref={field} draft={draft} />
      <div className="flex items-center justify-between gap-x-4">
        <div>{children}</div>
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
      </div>
    </form>
  );
}

/** Most of the time only the weight was wrong, so the same service comes first. */
const proposalFor = ({ label, proposal }: ParcelToSend): Proposed | undefined =>
  label?.made && label.carrier
    ? { carrier: label.carrier, code: label.made.code }
    : (proposal ?? undefined);

/** What happens to the label that the Parcel has now. */
const oldLabelNote = ({ carrier, made }: LabelOfParcel): string =>
  made && carrier && canCancel(carrier)
    ? `${titleOf(carrier)} cancels this label when the Parcel gets another one.`
    : made && carrier
      ? `${titleOf(carrier)} cannot cancel a label. Tear this one up when the Parcel gets another one.`
      : "Take this sticker off the box when the Parcel gets another one.";

/** Gives a Parcel a label, a better one, or the number of a sticker. */
export function LabelDrawer({ parcel, isOpen, onClose }: LabelDrawerProps): ReactNode {
  const field = useRef<HTMLInputElement>(null);
  const change = useParcelChange();
  const { offers } = useOffers(parcel);
  const [isSticker, setIsSticker] = useState<boolean>();
  // The Carrier has the box, so only its number can still be wrong.
  const canMake = offers.length > 0 && !parcel.taken_at;
  const hasSticker = isSticker ?? (parcel.label !== null && !parcel.label.made);
  const close = () => {
    change.reset();
    setIsSticker(undefined);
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
        <Drawer.Header>
          <Drawer.Title>{parcel.label ? "Change the label" : "Add a label"}</Drawer.Title>
          <Drawer.Description>
            {ordersIn(parcel.orders.map((order) => order.order_number))}, {parcel.receiver.name}
          </Drawer.Description>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-6 overflow-y-auto">
          {parcel.label && (
            <div className="flex flex-col gap-y-2">
              <Text size="small" leading="compact" weight="plus">
                Now
              </Text>
              <div className="flex items-center gap-x-4">
                <LabelLine label={parcel.label} />
              </div>
              {!parcel.taken_at && (
                <Text size="small" className="text-ui-fg-subtle text-pretty">
                  {oldLabelNote(parcel.label)}
                </Text>
              )}
            </div>
          )}
          <div className={clx("flex flex-col gap-y-4", parcel.label && "border-t pt-6")}>
            {parcel.label && canMake && !hasSticker && (
              <Text size="small" leading="compact" weight="plus">
                New label
              </Text>
            )}
            {canMake && !hasSticker ? (
              <MakeLabel
                field={field}
                isReady
                orderId={parcel.orders[0].order_id}
                proposal={proposalFor(parcel)}
                offers={offers}
                weight={null}
                isLoading={change.isPending}
                no={change.data?.no}
                onEdit={change.reset}
                onMake={(label) =>
                  change.mutate(
                    { does: "label", id: parcel.id, label },
                    { onSuccess: ({ no }) => !no && close() },
                  )
                }
              >
                <QuietButton onPress={() => setIsSticker(true)}>
                  I have a sticker already
                </QuietButton>
              </MakeLabel>
            ) : (
              <Sticker field={field} parcel={parcel} change={change} onClose={close}>
                {canMake && (
                  <QuietButton onPress={() => setIsSticker(false)}>Print a label</QuietButton>
                )}
              </Sticker>
            )}
          </div>
          {parcel.taken_at && (
            <Text size="small" className="text-ui-fg-subtle text-pretty">
              The Shopper has the email already. To give them the new link, send it again from the
              page of the Order.
            </Text>
          )}
        </Drawer.Body>
      </Drawer.Content>
    </Drawer>
  );
}
