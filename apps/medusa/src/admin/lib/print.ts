import { toast } from "@medusajs/ui";
import { Labels } from "@mze-store/carriers";
import { Option, Schema } from "effect";
import { Known } from "../../parcels/known";
import type { CarrierId } from "../../parcels/known";
import type { Sheet } from "../../parcels/schema";
import { sdk } from "./client";
import { placeAfter, putSheet, sheetNow } from "./paper";

const FRAME = "mze-print";

const withMessage = Schema.decodeUnknownOption(Schema.Struct({ message: Schema.String }));

/** Opens the print window of the browser on a PDF, without leaving the page. */
const openPrintWindow = (pdf: Blob): Promise<void> =>
  new Promise((resolve, reject) => {
    // The one before stays until now, because a print window can still be open on it.
    document.querySelector(`#${FRAME}`)?.remove();
    const frame = document.createElement("iframe");
    const url = URL.createObjectURL(pdf);
    frame.id = FRAME;
    frame.title = "Label";
    // A frame that is hidden in any other way prints an empty page in some browsers.
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.addEventListener("load", () => {
      try {
        frame.contentWindow?.print();
        resolve();
      } catch {
        // This browser keeps its PDF reader closed for the page, and not for a person.
        reject(new Error("This browser does not open the print window for a label."));
      }
    });
    frame.src = url;
    document.body.append(frame);
  });

/** What has to come out of the printer. */
export interface Printable {
  readonly parcelId: string;
  readonly carrier: CarrierId;
  /** How many boxes, and so how many labels. */
  readonly boxes: number;
}

/** The paper for one Carrier. Not every one prints on what the computer has. */
export const fitFor = (carrier: CarrierId, sheet: Sheet): Sheet | undefined => {
  const labels: Labels.Labels | undefined = Option.getOrUndefined(Known.find(carrier))?.labels;

  return labels && Labels.fit(labels, sheet);
};

const getAndPrint = async ({ parcelId, carrier, boxes }: Printable): Promise<void> => {
  const sheet = sheetNow();
  const response = await sdk.client.fetch<Response>(`/admin/parcels/${parcelId}/label`, {
    method: "POST",
    headers: { accept: "*/*" },
    body: sheet,
  });
  await openPrintWindow(await response.blob());
  if (fitFor(carrier, sheet)?.paper === sheet.paper) {
    putSheet(placeAfter(sheet, boxes));
  }
};

/**
 * Prints the label of a Parcel. It never fails: the Parcel is packed by now, and a person can print
 * it again.
 */
export async function printLabel(printable: Printable): Promise<void> {
  const waiting = toast.loading("The label comes from the Carrier.");
  try {
    await getAndPrint(printable);
  } catch (error) {
    toast.error("The label did not print", {
      description: Option.getOrUndefined(withMessage(error))?.message ?? "",
      action: {
        label: "Print again",
        altText: "Print the label again",
        onClick: () => void printLabel(printable),
      },
    });
  } finally {
    toast.dismiss(waiting);
  }
}
