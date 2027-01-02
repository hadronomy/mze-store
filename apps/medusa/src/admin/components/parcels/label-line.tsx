import { Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import type { Label } from "../../../parcels/types";
import { CarrierLogo } from "./carrier-logo";
import { ParcelNumber } from "./parcel-number";

/** The sticker of a Parcel in one line. */
export const LabelLine = ({ label }: { label: Label | null }): ReactNode =>
  label ? (
    <>
      {label.carrier && <CarrierLogo carrier={label.carrier} />}
      <ParcelNumber number={label.number} />
    </>
  ) : (
    <Text size="small" leading="compact" className="text-ui-fg-subtle">
      No number
    </Text>
  );
