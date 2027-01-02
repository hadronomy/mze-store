import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { z } from "@medusajs/framework/zod";
import {
  acquireLockStep,
  cancelOrderFulfillmentWorkflow,
  createOrderFulfillmentWorkflow,
  releaseLockStep,
} from "@medusajs/medusa/core-flows";
import { Result } from "effect";
import { cancelLabel, makeLabel } from "~/carriers/labels";
import { titleOf } from "~/parcels/known";
import { checkLabel, describeParcel, storedLabelOf } from "~/parcels/label";
import type { StoredLabel } from "~/parcels/label";
import { forgetLabel } from "~/parcels/moves";
import { readParts } from "~/parcels/parts";
import type { Made } from "~/parcels/parts";
import { readParcels, readToPack } from "~/parcels/read";
import type { NewLabel, Pack, SaidLabel } from "~/parcels/schema";
import type { No, OrderToPack, Receiver } from "~/parcels/types";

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
  async ({ order_ids: orderIds }: Pick<Pack, "order_ids">, { container }) => {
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
      numbers: orders.map(({ order_number: number }) => number),
      receiver: first.receiver,
      destination: orders.length > 1 ? await readDestination(container, first.order_id) : null,
    });
  },
);

interface Labelling {
  readonly label: SaidLabel | NewLabel | null;
  /** The Parcel that gets the label, when it exists already. */
  readonly parcelId: string | null;
  readonly receiver: Receiver;
  readonly numbers: ReadonlyArray<number>;
}

interface Labelled {
  readonly label: StoredLabel | null;
  /** The label, when the Carrier made it just now. */
  readonly made: Made | null;
  /** Why there is no label. */
  readonly no: No | null;
}

/** Checks the number of a sticker, or asks the Carrier for a label. */
async function findLabel(
  container: MedusaContainer,
  { label, parcelId, receiver, numbers }: Labelling,
): Promise<Labelled> {
  const { postal_code: postalCode } = receiver;
  const nothing: Labelled = { label: null, made: null, no: null };
  if (!label) {
    return nothing;
  }
  if ("number" in label) {
    return { ...nothing, label: await checkLabel(container, label, { postalCode, parcelId }) };
  }
  const { carrier, service, boxes: grams } = label;
  const given = await describeParcel(container, label, receiver, numbers);

  return Result.match(await makeLabel(container, carrier, given), {
    onFailure: (no) => ({ ...nothing, no }),
    onSuccess: ({ number, whole, boxes: [first, ...others] }) => {
      const made: Made = {
        carrier,
        service,
        grams,
        sent: { number, whole, boxes: [first, ...others] },
      };

      return { ...nothing, label: storedLabelOf(made, postalCode), made };
    },
  });
}

const labelStep = createStep(
  "label",
  async (input: Labelling, { container }) => {
    const found = await findLabel(container, input);

    return new StepResponse(found, found.made);
  },
  async (made, { container }) => {
    if (made) {
      await cancelLabel(container, made.carrier, made.sent);
      // Not every Carrier can forget a label, and somebody can have printed this one already.
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn(
          `Nobody packed the Parcel ${made.sent.number} of ${titleOf(made.carrier)}. Nobody should use its label.`,
        );
    }
  },
);

interface Box {
  readonly orders: ReadonlyArray<{
    readonly id: string;
    readonly items: ReadonlyArray<{ readonly id: string; readonly quantity: number }>;
  }>;
  readonly destination: Destination | null;
  readonly label: StoredLabel | null;
  readonly made: Made | null;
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
  async ({ orders, destination, label, made, operatorId }: Box, { container }) => {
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
            metadata: first ? { parcel_id: first.fulfillmentId } : { ...(made && { made }) },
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

    return new StepResponse(packed[0]?.fulfillmentId ?? null, packed);
  },
  async (packed, { container }) => putBack(container, packed ?? []),
);

/**
 * Puts everything that is left of some Orders in one Parcel. The Shopper hears nothing yet. When the
 * Carrier makes no label, nothing is packed.
 */
export const packParcelWorkflow = createWorkflow(
  "pack-parcel",
  (input: WorkflowData<Pack & { readonly operatorId: string }>) => {
    // Medusa locks an Order only after this has read what is left of it. Without locks of its own,
    // two presses at the same time make two Parcels. A Carrier can take half a minute to answer.
    const key = transform(input, ({ order_ids: ids }) =>
      [...new Set(ids)].toSorted().map((id) => `pack:${id}`),
    );
    acquireLockStep({ key, timeout: 5, ttl: 90 });
    const inside = whatToPackStep({ order_ids: input.order_ids });
    const answer = labelStep({
      label: input.label,
      parcelId: null,
      receiver: inside.receiver,
      numbers: inside.numbers,
    });
    const parcelId = when(answer, ({ no }) => no === null).then(() =>
      closeBoxStep({
        orders: inside.orders,
        destination: inside.destination,
        label: answer.label,
        made: answer.made,
        operatorId: input.operatorId,
      }),
    );
    releaseLockStep({ key });

    return new WorkflowResponse(
      transform({ answer, parcelId }, ({ answer: { no }, parcelId: id }) => ({
        no,
        parcel_id: id ?? null,
      })),
    );
  },
);

interface ChangeLabelInput {
  readonly parcelId: string;
  readonly label: SaidLabel | NewLabel;
}

const findParcelStep = createStep(
  "find-parcel",
  async ({ parcelId, label }: ChangeLabelInput, { container }) => {
    const parts = await readParts(container, [parcelId]);
    const [first] = parts;
    if (!first) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Somebody unpacked this Parcel.");
    }
    if ("boxes" in label && first.shipped_at) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The Carrier has this Parcel already, so it needs no other label.",
      );
    }
    const parcel = (await readParcels(container, "of_order", [first.order.id])).find(
      ({ id }) => id === parcelId,
    );
    if (!parcel) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "No Carrier brings this Parcel.");
    }

    return new StepResponse({
      receiver: parcel.receiver,
      numbers: parcel.orders.map(({ order_number: number }) => number),
    });
  },
);

/** Puts the label on every part of the Parcel, and makes the Carrier forget the one before. */
const putLabelStep = createStep(
  "put-label",
  async ({ parcelId, label, made }: Labelled & { readonly parcelId: string }, { container }) => {
    const fulfillments = container.resolve(Modules.FULFILLMENT);
    const parts = await readParts(container, [parcelId]);
    const before = parts.map(({ id, labels, metadata }) => ({
      id,
      labels,
      metadata: metadata ?? null,
    }));
    for (const { id, metadata } of before) {
      await fulfillments.updateFulfillment(id, {
        labels: label ? [{ ...label }] : [],
        ...(made && id === parcelId && { metadata: { ...metadata, made } }),
      });
    }

    return new StepResponse(await forgetLabel(container, parts[0]), before);
  },
  async (before, { container }) => {
    for (const { id, labels, metadata } of before ?? []) {
      await container.resolve(Modules.FULFILLMENT).updateFulfillment(id, { labels, metadata });
    }
  },
);

/** Gives a Parcel its number, a better one, or a new label. */
export const changeLabelWorkflow = createWorkflow(
  "change-label",
  (input: WorkflowData<ChangeLabelInput>) => {
    const key = transform(input, ({ parcelId }) => `label:${parcelId}`);
    acquireLockStep({ key, timeout: 5, ttl: 90 });
    const parcel = findParcelStep(input);
    const answer = labelStep({
      label: input.label,
      parcelId: input.parcelId,
      receiver: parcel.receiver,
      numbers: parcel.numbers,
    });
    const kept = when(answer, ({ no }) => no === null).then(() =>
      putLabelStep({
        parcelId: input.parcelId,
        label: answer.label,
        made: answer.made,
        no: answer.no,
      }),
    );
    releaseLockStep({ key });

    return new WorkflowResponse(
      transform({ answer, kept }, ({ answer: { no }, kept: old }) => ({ no, kept: old ?? null })),
    );
  },
);
