import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { MedusaContainer, NotificationDTO } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { MAIL_KINDS, MAIL_STATE, MAIL_SUBJECT, newsOf, sentAbout } from "~/email/mail";
import type { MailKind } from "~/email/mail";
import { readShop } from "~/checkout/shop";
import { PartOfSchema } from "~/parcels/parts";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import { followOrdersWorkflow } from "~/workflows/follow-orders";
import { sendOrderEmailWorkflow } from "~/workflows/send-order-email";
import type { SendOrderEmail } from "./schema";
import type { OrderEmail, OrderEmailsResponse } from "./types";

const Moment = z.coerce.date().nullish();

const Parcels = z.object({
  fulfillments: z.array(
    z.object({
      id: z.string(),
      metadata: PartOfSchema,
      created_at: z.coerce.date(),
      shipped_at: Moment,
      canceled_at: Moment,
      shipping_option_id: z.string(),
    }),
  ),
});

const emailOf = (
  kind: MailKind,
  about: string,
  latest: NotificationDTO | undefined,
): OrderEmail => ({
  // The one that went out wins: a parcel can be cancelled after its email.
  kind: latest ? z.enum(MAIL_KINDS).parse(latest.template) : kind,
  about,
  state: latest ? MAIL_STATE[latest.status] : "none",
  to: latest?.to ?? null,
  at: latest ? new Date(latest.created_at).toISOString() : null,
});

const emailsOf = async (
  container: MedusaContainer,
  orderId: string,
): Promise<OrderEmailsResponse> => {
  const {
    data: [stored],
  } = await container.resolve(ContainerRegistrationKeys.QUERY).graph(
    {
      entity: "order",
      fields: ["fulfillments.*"],
      filters: { id: orderId },
    },
    { throwIfKeyNotFound: true },
  );
  const parcels = await Promise.all(
    Parcels.parse(stored)
      .fulfillments.toSorted((one, other) => one.created_at.getTime() - other.created_at.getTime())
      .map(async ({ metadata, ...parcel }) => ({
        ...parcel,
        id: metadata?.parcel_id ?? parcel.id,
        isPickup: (await readShop(container, parcel.shipping_option_id)) !== undefined,
      })),
  );
  const invoices = await container
    .resolve<OdooModuleService>(ODOO_MODULE)
    .listSyncRecords(
      { order_id: orderId, invoice_id: { $ne: null } },
      { order: { happened_at: "ASC" } },
    );
  const sent = await sentAbout(container, [
    orderId,
    ...[...parcels, ...invoices].map(({ id }) => id),
  ]);
  const latestAbout = (id: string) => sent.find(({ resource_id: about }) => about === id);

  return {
    emails: [
      emailOf("order-confirmation", orderId, latestAbout(orderId)),
      ...parcels.flatMap((parcel) => {
        const latest = latestAbout(parcel.id);
        const news = newsOf({
          isPickup: parcel.isPickup,
          isShipped: Boolean(parcel.shipped_at),
          isCancelled: Boolean(parcel.canceled_at),
        });

        return latest || news ? [emailOf(news ?? "on-its-way", parcel.id, latest)] : [];
      }),
      ...invoices.map(({ id, kind }) =>
        emailOf(kind === "refund" ? "credit-note" : "invoice", id, latestAbout(id)),
      ),
    ],
  };
};

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<OrderEmailsResponse>,
): Promise<void> {
  res.json(await emailsOf(req.scope, req.params["id"] ?? ""));
}

/** Sends one of the emails again, to the address that the Order has now. */
export async function POST(
  req: AuthenticatedMedusaRequest<SendOrderEmail>,
  res: MedusaResponse<OrderEmailsResponse>,
): Promise<void> {
  const orderId = req.params["id"] ?? "";
  const { about } = req.validatedBody;
  const { emails } = await emailsOf(req.scope, orderId);
  const email = emails.find(({ about: id }) => id === about);
  if (!email) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This Order has no such email yet.");
  }
  const type = MAIL_SUBJECT[email.kind];
  if (type === "invoice") {
    await followOrdersWorkflow(req.scope).run({ input: { again: about } });
  } else {
    await sendOrderEmailWorkflow(req.scope).run({
      input: { about: { type, id: about }, again: true },
    });
  }

  res.json(await emailsOf(req.scope, orderId));
}
