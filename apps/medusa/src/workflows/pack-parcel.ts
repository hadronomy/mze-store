import { MedusaError, Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep,
  createOrderFulfillmentWorkflow,
  releaseLockStep,
} from "@medusajs/medusa/core-flows";
import type { Pack, SaidLabel } from "~/parcels/schema";
import { checkLabel } from "~/parcels/label";
import type { StoredLabel } from "~/parcels/label";
import { readToPack } from "~/parcels/read";

interface Stick {
  readonly parcelId: string;
  /** Nothing leaves the Parcel as it is. */
  readonly label: StoredLabel | null;
}

const stickStep = createStep(
  "stick-label",
  async ({ parcelId, label }: Stick, { container }) => {
    if (!label) {
      return new StepResponse(undefined);
    }
    const parcels = container.resolve(Modules.FULFILLMENT);
    const { labels } = await parcels.retrieveFulfillment(parcelId, { relations: ["labels"] });
    await parcels.updateFulfillment(parcelId, { labels: [label] });

    return new StepResponse(undefined, { parcelId, labels });
  },
  async (done, { container }) => {
    if (done) {
      const { parcelId, labels } = done;
      await container.resolve(Modules.FULFILLMENT).updateFulfillment(parcelId, { labels });
    }
  },
);

const whatToPackStep = createStep(
  "what-to-pack",
  async ({ order_id: orderId, label }: Pack, { container }) => {
    const [order] = await readToPack(container, orderId);
    if (!order) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Nothing of this Order is left to pack. Somebody packed it, or cancelled it.",
      );
    }

    return new StepResponse({
      items: order.lines.map(({ id, quantity }) => ({ id, quantity })),
      label:
        label &&
        (await checkLabel(container, label, {
          postalCode: order.receiver.postal_code,
          parcelId: null,
        })),
    });
  },
);

/** Puts everything that is left of an Order in one Parcel. The Shopper hears nothing yet. */
export const packParcelWorkflow = createWorkflow(
  "pack-parcel",
  (input: WorkflowData<Pack & { readonly operatorId: string }>) => {
    // Medusa locks the Order only after this has read what is left of it. Without a lock of its own,
    // two presses at the same time make two Parcels.
    const key = transform(input, ({ order_id: orderId }) => `pack:${orderId}`);
    acquireLockStep({ key, timeout: 5, ttl: 30 });
    const inside = whatToPackStep(input);
    const parcel = createOrderFulfillmentWorkflow.runAsStep({
      input: transform({ input, inside }, ({ input: { order_id, operatorId }, inside: what }) => ({
        order_id,
        created_by: operatorId,
        items: what.items,
      })),
    });
    // The provider of Medusa answers without a label, and that answer replaces what came before it.
    stickStep({ parcelId: parcel.id, label: inside.label });
    releaseLockStep({ key });
  },
);

const checkLabelStep = createStep(
  "check-label",
  async ({ parcelId, label }: ChangeLabelInput, { container }) => {
    const { delivery_address: to, canceled_at: cancelledAt } = await container
      .resolve(Modules.FULFILLMENT)
      .retrieveFulfillment(parcelId, { relations: ["delivery_address"] });
    if (cancelledAt) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Somebody unpacked this Parcel.");
    }

    return new StepResponse({
      parcelId,
      label: await checkLabel(container, label, { postalCode: to.postal_code ?? "", parcelId }),
    });
  },
);

interface ChangeLabelInput {
  readonly parcelId: string;
  readonly label: SaidLabel;
}

/** Gives a Parcel its number, or a better one. */
export const changeLabelWorkflow = createWorkflow(
  "change-label",
  (input: WorkflowData<ChangeLabelInput>) => {
    stickStep(checkLabelStep(input));
  },
);
