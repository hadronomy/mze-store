import type { CreateNotificationDTO, MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { Lines, Listing } from "@mze-store/catalog";
import { Schema } from "effect";
import { writeToOperator } from "~/email/operator-letter";
import { ENV } from "~/environment";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import type { Contact } from "~/modules/odoo/service";
import { CHECK_EVERY_MS } from "./schedule";

const HOUR_MS = 60 * 60 * 1000;

/** The clock of the shop, because the people who read this stand under it. */
const time = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Atlantic/Canary",
});

/** What each problem means, and how long it lasts before it is worth an email. */
const PROBLEM = {
  silent: {
    title: "Odoo does not answer",
    advice:
      "The shop sells on with what it knows, and asks again every five minutes. When Odoo comes back, you have nothing to do.",
    emailAfterMs: HOUR_MS,
  },
  stuck: {
    title: "The shop cannot follow Odoo",
    advice:
      "The shop sells on with what it knows, but this does not pass with no help. Somebody must correct it.",
    // Until the second check, a restart in the middle of the first one can be the cause.
    emailAfterMs: CHECK_EVERY_MS / 2,
  },
} as const;

type Alert = CreateNotificationDTO & { readonly idempotency_key: string };

const bell = (key: string, title: string, description: string): Alert => ({
  to: "",
  channel: "feed",
  template: "admin-ui",
  data: { title, description },
  idempotency_key: `${key}:bell`,
});

/**
 * Everything to say about the present stretch. Each alert has a key, and Medusa
 * sends a key once, so every check can ask for all of them.
 */
export const alertsAbout = (
  { id, state, since, seen_at, reason }: Contact,
  operators: ReadonlyArray<{ readonly id: string; readonly email: string }>,
): ReadonlyArray<Alert> => {
  if (state !== "silent" && state !== "stuck") {
    return [];
  }
  const { title, advice, emailAfterMs } = PROBLEM[state];
  const isLong = seen_at.getTime() - since.getTime() >= emailAfterMs;

  return [
    bell(id, title, reason ?? advice),
    ...(isLong
      ? operators.map((operator) => ({
          to: operator.email,
          channel: "email",
          template: "odoo-problem",
          content: writeToOperator({
            subject: title,
            paragraphs: [
              `${title} since ${time.format(since)}.`,
              advice,
              `The latest check said: “${reason ?? ""}”`,
            ],
            link: {
              name: "Open Odoo in the admin",
              href: new URL("/app/settings/odoo", ENV.MEDUSA_URL).href,
            },
          }),
          idempotency_key: `${id}:${operator.id}`,
        }))
      : []),
  ];
};

/** An automatic import has nobody who looks at its result, so the bell tells what it left for an Operator. */
export const alertsAfter = (
  importId: string,
  groups: ReadonlyArray<Lines.Group>,
): ReadonlyArray<Alert> => {
  const waiting = groups.flatMap(({ lines }) => lines).filter(({ waits }) => waits).length;

  return waiting === 0
    ? []
    : [
        bell(
          importId,
          waiting === 1 ? "1 change waits for you" : `${waiting} changes wait for you`,
          "Odoo asks for something that the shop does not do alone. Look at it in Products > Catalog.",
        ),
      ];
};

const decodeChange = Schema.decodeUnknownSync(Listing.Change);

/** Tells the Operators what an automatic import met. */
export async function alertOperators(container: MedusaContainer, importId: string): Promise<void> {
  const [contact, { change }, { data: operators }] = await Promise.all([
    container.resolve<OdooModuleService>(ODOO_MODULE).currentContact(),
    container.resolve<CatalogModuleService>(CATALOG_MODULE).retrieveCatalogImport(importId),
    container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({ entity: "user", fields: ["id", "email"] }),
  ]);
  const alerts = [
    ...(contact === null ? [] : alertsAbout(contact, operators)),
    ...(change === null ? [] : alertsAfter(importId, Lines.of(decodeChange(change)))),
  ];
  if (alerts.length > 0) {
    await container.resolve(Modules.NOTIFICATION).createNotifications([...alerts]);
  }
}
