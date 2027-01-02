import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { z } from "@medusajs/framework/zod";
import {
  acquireLockStep,
  cancelOrderFulfillmentWorkflow,
  createOrderFulfillmentWorkflow,
  releaseLockStep,
} from "@medusajs/medusa/core-flows";
import { checkLabel } from "~/parcels/label";
import type { StoredLabel } from "~/parcels/label";
import { readParts } from "~/parcels/parts";
import { readToPack } from "~/parcels/read";
import type { Pack, SaidLabel } from "~/parcels/schema";
import type { OrderToPack } from "~/parcels/types";

const Text = z.string().nullish().default(null);

/** Every field, because Medusa puts this over the address of the other Order, and a hole keeps that one. */
const Destination = z.object({
  first_name: Text,
  last_name: Text,
  company: Text,
  address_1: Text,
  address_2: Text,
  city: Text,
  province: Text,
  postal_code: Text,
  country_code: Text,
  phone: Text,
});
type Destination = z.infer<typeof Destination>;

async function readDestination(container: MedusaContainer, orderId: string): Promise<Destination> {
  const {
    data: [order],
  } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: ["shipping_address.*"],
    filters: { id: orderId },
  });

  return z.object({ shipping_address: Destination }).parse(order).shipping_address;
}

/** Two boxes of two people never become one. */
const areOfOnePerson = ([first, ...others]: ReadonlyArray<OrderToPack>): boolean =>
  others.every(({ email }) => email !== null && email === first?.email);

const whatToPackStep = createStep(
  "what-to-pack",
  async ({ order_ids: orderIds, label }: Pack, { container }) => {
    const waiting = new Map(
      (await readToPack(container, orderIds)).map((order) => [order.order_id, order]),
    );
    const orders = [...new Set(orderIds)].map((id) => {
      const order = waiting.get(id);
      if (!order) {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Nothing of this Order is left to pack. Somebody packed it, or cancelled it.",
        );
      }

      return order;
    });
    const [first] = orders;
    if (!first || !areOfOnePerson(orders)) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "These Orders are of different people, so they need a Parcel each.",
      );
    }

    return new StepResponse({
      orders: orders.map((order) => ({
        id: order.order_id,
        items: order.lines.map(({ id, quantity }) => ({ id, quantity })),
      })),
      destination: orders.length > 1 ? await readDestination(container, first.order_id) : null,
      label:
        label &&
        (await checkLabel(container, label, {
          postalCode: first.receiver.postal_code,
          parcelId: null,
        })),
    });
  },
);

interface Box {
  readonly orders: ReadonlyArray<{
    readonly id: string;
    readonly items: ReadonlyArray<{ readonly id: string; readonly quantity: number }>;
  }>;
  readonly destination: Destination | null;
  readonly label: StoredLabel | null;
  readonly operatorId: string;
}

interface Packed {
  readonly orderId: string;
  readonly fulfillmentId: string;
}

async function putBack(container: MedusaContainer, packed: ReadonlyArray<Packed>): Promise<void> {
  for (const { orderId, fulfillmentId } of packed) {
    await cancelOrderFulfillmentWorkflow(container).run({
      input: { order_id: orderId, fulfillment_id: fulfillmentId, no_notification: true },
    });
  }
}

/** Medusa packs one Order at a time. When one fails, the ones before it go back to the shelf. */
const closeBoxStep = createStep(
  "close-box",
  async ({ orders, destination, label, operatorId }: Box, { container }) => {
    const packed: Array<Packed> = [];
    try {
      for (const { id, items } of orders) {
        const [first] = packed;
        const { result } = await createOrderFulfillmentWorkflow(container).run({
          input: {
            order_id: id,
            created_by: operatorId,
            items: [...items],
            ...(destination && { delivery_address: destination }),
            ...(first && { metadata: { parcel_id: first.fulfillmentId } }),
          },
        });
        packed.push({ orderId: id, fulfillmentId: result.id });
        if (label) {
          // The provider of Medusa answers without a label, and that replaces one given before.
          await container
            .resolve(Modules.FULFILLMENT)
            .updateFulfillment(result.id, { labels: [{ ...label }] });
        }
      }
    } catch (error) {
      await putBack(container, packed);
      throw error;
    }

    return new StepResponse(undefined, packed);
  },
  async (packed, { container }) => putBack(container, packed ?? []),
);

/** Puts everything that is left of some Orders in one Parcel. The Shopper hears nothing yet. */
export const packParcelWorkflow = createWorkflow(
  "pack-parcel",
  (input: WorkflowData<Pack & { readonly operatorId: string }>) => {
    // Medusa locks an Order only after this has read what is left of it. Without locks of its own,
    // two presses at the same time make two Parcels.
    const key = transform(input, ({ order_ids: ids }) =>
      [...new Set(ids)].toSorted().map((id) => `pack:${id}`),
    );
    acquireLockStep({ key, timeout: 5, ttl: 30 });
    const inside = whatToPackStep(input);
    closeBoxStep(
      transform({ input, inside }, ({ input: { operatorId }, inside: what }) => ({
        ...what,
        operatorId,
      })),
    );
    releaseLockStep({ key });
  },
);

interface ChangeLabelInput {
  readonly parcelId: string;
  readonly label: SaidLabel;
}

const changeLabelStep = createStep(
  "change-label",
  async ({ parcelId, label: said }: ChangeLabelInput, { container }) => {
    const parts = await readParts(container, [parcelId]);
    const [first] = parts;
    if (!first) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Somebody unpacked this Parcel.");
    }
    const label = await checkLabel(container, said, {
      postalCode: first.delivery_address?.postal_code ?? "",
      parcelId,
    });
    const before = parts.map(({ id, labels }) => ({ id, labels }));
    for (const { id } of parts) {
      await container
        .resolve(Modules.FULFILLMENT)
        .updateFulfillment(id, { labels: [{ ...label }] });
    }

    return new StepResponse(undefined, before);
  },
  async (before, { container }) => {
    for (const { id, labels } of before ?? []) {
      await container.resolve(Modules.FULFILLMENT).updateFulfillment(id, { labels });
    }
  },
);

/** Gives a Parcel its number, or a better one. */
export const changeLabelWorkflow = createWorkflow(
  "change-label",
  (input: WorkflowData<ChangeLabelInput>) => {
    changeLabelStep(input);
  },
);
