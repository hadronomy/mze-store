import { Text } from "@medusajs/ui";
import type { Parcel } from "@mze-store/carriers";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { titleOf } from "../../../parcels/known";
import type { CarrierId } from "../../../parcels/known";
import type { No } from "../../../parcels/types";

const PARTS: Readonly<Record<Parcel.Part, string>> = {
  service: "this service",
  boxes: "the weight",
  "from.name": "the name of the shop",
  "from.address": "the street of the shop",
  "from.city": "the city of the shop",
  "from.postalCode": "the postal code of the shop",
  "from.phone": "the telephone of the shop",
  "to.name": "the name of the Shopper",
  "to.address": "the street of the Shopper",
  "to.city": "the city of the Shopper",
  "to.postalCode": "the postal code of the Shopper",
  "to.phone": "the telephone of the Shopper",
};

interface Advice {
  readonly title: string;
  readonly said: string;
  /** Where an Operator can change it. */
  readonly fix?: { readonly to: string; readonly text: string };
}

const adviceFor = (no: No, carrier: string, orderId: string | undefined): Advice => {
  switch (no._tag) {
    case "NoAnswer":
      return {
        title: `${carrier} does not answer. There is no label.`,
        said: `${no.why} Press again in a moment. When two labels come out, only the last one is good.`,
      };
    case "Refused":
      return {
        title: `${carrier} does not accept the account of the shop.`,
        said: no.said,
        fix: { to: "/settings/carriers", text: "Open Settings › Carriers" },
      };
    case "Declined": {
      const [part] = no.about;
      const title = `${carrier} does not accept ${part ? PARTS[part] : "this Parcel"}. There is no label.`;
      const fix = part?.startsWith("from.")
        ? { to: "/settings/locations", text: "Correct it in Settings › Locations" }
        : part?.startsWith("to.") && orderId
          ? { to: `/orders/${orderId}`, text: "Correct it on the Order" }
          : undefined;

      return { title, said: no.said, ...(fix && { fix }) };
    }
  }
};

interface CarrierNoProps {
  readonly no: No;
  readonly carrier: CarrierId;
  /** The Order that gives the address. */
  readonly orderId?: string | undefined;
}

/** Why there is no label, in the words of the Carrier, and where to go now. */
export const CarrierNo = ({ no, carrier, orderId }: CarrierNoProps): ReactNode => {
  const { title, said, fix } = adviceFor(no, titleOf(carrier), orderId);

  return (
    <div role="alert">
      <Text size="small" leading="compact" weight="plus" className="text-ui-fg-error text-pretty">
        {title}
      </Text>
      <Text size="small" className="text-ui-fg-subtle mt-1 text-pretty">
        {said}
      </Text>
      {fix && (
        <Link
          to={fix.to}
          className="txt-compact-small-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover mt-1 inline-block"
        >
          {fix.text}
        </Link>
      )}
    </div>
  );
};
