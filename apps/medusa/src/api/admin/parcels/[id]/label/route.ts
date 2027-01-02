import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { Result } from "effect";
import { printLabel } from "~/carriers/labels";
import type { No } from "~/parcels/types";
import { titleOf } from "~/parcels/known";
import { madeOf, readParts } from "~/parcels/parts";
import type { Sheet } from "~/parcels/schema";

const sentenceOf = (title: string, no: No): string =>
  no._tag === "NoAnswer" ? `${title} does not answer. ${no.why}` : `${title} says: ${no.said}`;

/** The labels of a Parcel, ready to print. It is a POST, because a label has an address on it. */
export async function POST(req: MedusaRequest<Sheet>, res: MedusaResponse): Promise<void> {
  const [first] = await readParts(req.scope, [req.params["id"] ?? ""]);
  const made = first && madeOf(first);
  if (!made) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "No Carrier made a label for this Parcel, so there is nothing to print.",
    );
  }
  const pdf = Result.getOrThrowWith(
    await printLabel(req.scope, made.carrier, made.sent, req.validatedBody),
    (no) => new MedusaError(MedusaError.Types.NOT_ALLOWED, sentenceOf(titleOf(made.carrier), no)),
  );

  res
    .set({ "Content-Type": "application/pdf", "Cache-Control": "private, no-store" })
    .send(Buffer.from(pdf));
}
