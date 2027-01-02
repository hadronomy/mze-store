import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Known } from "./known";

/**
 * The Parcel that a fulfillment is a part of, in SQL. Medusa makes one fulfillment for each Order, so
 * a Parcel with two Orders has two. The later ones remember the first, and the first is the Parcel.
 */
export const parcelIdOf = (fulfillment: string) =>
  `coalesce(${fulfillment}.metadata->>'parcel_id', ${fulfillment}.id)`;

/** A label that a Carrier made for the shop, and everything that it needs to print or cancel it. */
export const MadeSchema = z.object({
  carrier: z.enum(Known.list.map(({ id }) => id)),
  /** The code of the Carrier Service. */
  service: z.string(),
  /** The grams of each box. */
  grams: z.array(z.number()),
  sent: z.object({
    number: z.string(),
    whole: z.string(),
    boxes: z.tuple([z.string()], z.string()),
  }),
});
export type Made = z.infer<typeof MadeSchema>;

/** What a fulfillment remembers of its Parcel. */
export const PartOfSchema = z
  .object({
    /** The Parcel, when another fulfillment is the first in the box. */
    parcel_id: z.string().optional(),
    made: MadeSchema.optional(),
  })
  .nullish();

/** The label that the Carrier made, until somebody gives the Parcel another number. */
export const madeOf = ({
  metadata,
  labels,
}: {
  readonly metadata?: z.infer<typeof PartOfSchema>;
  readonly labels: ReadonlyArray<{ readonly tracking_number: string }>;
}): Made | null =>
  metadata?.made && metadata.made.sent.number === labels[0]?.tracking_number ? metadata.made : null;

const Ids = z.object({ rows: z.array(z.object({ id: z.string() })) });

/** The Parcel of one fulfillment. */
export async function findParcelId(
  container: MedusaContainer,
  fulfillmentId: string,
): Promise<string> {
  const { rows } = Ids.parse(
    await container
      .resolve(ContainerRegistrationKeys.PG_CONNECTION)
      .raw(`select ${parcelIdOf("part")} as id from fulfillment as part where part.id = :id`, {
        id: fulfillmentId,
      }),
  );

  return rows[0]?.id ?? fulfillmentId;
}

/** The fulfillments of some Parcels, also the cancelled ones. */
export const partIdsOf = async (
  container: MedusaContainer,
  parcelIds: ReadonlyArray<string>,
): Promise<ReadonlyArray<string>> =>
  Ids.parse(
    await container.resolve(ContainerRegistrationKeys.PG_CONNECTION).raw(
      `select part.id from fulfillment as part
         where part.deleted_at is null and ${parcelIdOf("part")} = any(:parcelIds)
         order by part.created_at`,
      { parcelIds: [...parcelIds] },
    ),
  ).rows.map(({ id }) => id);

const Moment = z.coerce.date().nullish();

const Parts = z.array(
  z.object({
    id: z.string(),
    shipped_at: Moment,
    delivered_at: Moment,
    metadata: PartOfSchema,
    order: z.object({ id: z.string() }),
    labels: z.array(
      z.object({ tracking_number: z.string(), tracking_url: z.string(), label_url: z.string() }),
    ),
  }),
);
export type Part = z.infer<typeof Parts>[number];

/** What is in some Parcels now, one Order after the other. Nothing when somebody unpacked them. */
export async function readParts(
  container: MedusaContainer,
  parcelIds: ReadonlyArray<string>,
): Promise<ReadonlyArray<Part>> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "fulfillment",
    fields: ["id", "shipped_at", "delivered_at", "metadata", "order.id", "labels.*"],
    filters: { id: [...(await partIdsOf(container, parcelIds))], canceled_at: null },
    pagination: { order: { created_at: "ASC" } },
  });

  return Parts.parse(data);
}
