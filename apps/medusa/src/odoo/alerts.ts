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
import { readOrderProblems } from "~/orders/problems";
import type { OrderProblem } from "~/orders/problems";
import { readShortages, titleOf } from "~/stock/shortages";
import type { Shortage } from "~/stock/shortages";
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
      "The shop sells on with what it knows, and asks again and again. After 15 minutes it stops to sell what has only a few pieces left. When Odoo comes back, you have nothing to do.",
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

interface Operator {
  readonly id: string;
  readonly email: string;
}

const emails = (
  key: string,
  operators: ReadonlyArray<Operator>,
  letter: Parameters<typeof writeToOperator>[0],
): ReadonlyArray<Alert> =>
  operators.map(({ id, email }) => ({
    to: email,
    channel: "email",
    template: "odoo-problem",
    content: writeToOperator(letter),
    idempotency_key: `${key}:${id}`,
  }));

/**
 * Everything to say about the present stretch. Each alert has a key, and Medusa
 * sends a key once, so every check can ask for all of them.
 */
export const alertsAbout = (
  { id, state, since, seen_at, reason }: Contact,
  operators: ReadonlyArray<Operator>,
): ReadonlyArray<Alert> => {
  if (state !== "silent" && state !== "stuck") {
    return [];
  }
  const { title, advice, emailAfterMs } = PROBLEM[state];
  const isLong = seen_at.getTime() - since.getTime() >= emailAfterMs;

  return [
    bell(id, title, reason ?? advice),
    ...(isLong
      ? emails(id, operators, {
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
        })
      : []),
  ];
};

/** The till sold what an Order needs. Somebody must act before the Shopper waits for nothing, so the email goes at once. */
export const alertsAboutShortage = (
  shortage: Shortage,
  operators: ReadonlyArray<Operator>,
): ReadonlyArray<Alert> => {
  const title = titleOf(shortage);
  const key = `shortage:${shortage.id}`;
  const advice = "Find the missing pieces, or cancel the Order and give the money back.";

  return [
    bell(key, title, advice),
    ...emails(key, operators, {
      subject: title,
      paragraphs: [
        `${title}. The shop sold them to somebody else at nearly the same moment.`,
        advice,
      ],
      link: {
        name: `Open Order ${shortage.orderNumber}`,
        href: new URL(`/app/orders/${shortage.orderId}`, ENV.MEDUSA_URL).href,
      },
    }),
  ];
};

/** Somebody paid, and has no Invoice. That cannot wait for the next look at the admin. */
export const alertsAboutOrder = (
  { key, title, reason, advice, orderId, orderNumber }: OrderProblem,
  operators: ReadonlyArray<Operator>,
): ReadonlyArray<Alert> => [
  bell(key, title, reason || advice),
  ...emails(key, operators, {
    subject: title,
    paragraphs: [`${title}.`, ...(reason ? [`The latest try said: “${reason}”`] : []), advice],
    link: {
      name: `Open Order ${orderNumber}`,
      href: new URL(`/app/orders/${orderId}`, ENV.MEDUSA_URL).href,
    },
  }),
];

/** Odoo is silent, and more Variants just left the shop. One bell for each silence is enough. */
export const alertAboutBlindness = (stoppedCount: number, readAt: Date): Alert =>
  bell(
    `blind:${readAt.toISOString()}`,
    stoppedCount === 1
      ? "1 Variant with few pieces left is not for sale"
      : `${stoppedCount} Variants with few pieces left are not for sale`,
    "Odoo does not say what the till sells, so the last pieces can be gone. They come back alone when Odoo answers.",
  );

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

const readOperators = async (container: MedusaContainer): Promise<ReadonlyArray<Operator>> =>
  (
    await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({ entity: "user", fields: ["id", "email"] })
  ).data;

export async function send(
  container: MedusaContainer,
  alerts: ReadonlyArray<Alert>,
): Promise<void> {
  if (alerts.length > 0) {
    await container.resolve(Modules.NOTIFICATION).createNotifications([...alerts]);
  }
}

/** Tells the Operators what an automatic import met. */
export async function alertOperators(container: MedusaContainer, importId: string): Promise<void> {
  const [contact, { change }, operators] = await Promise.all([
    container.resolve<OdooModuleService>(ODOO_MODULE).currentContact(),
    container.resolve<CatalogModuleService>(CATALOG_MODULE).retrieveCatalogImport(importId),
    readOperators(container),
  ]);
  await send(container, [
    ...(contact === null ? [] : alertsAbout(contact, operators)),
    ...(change === null ? [] : alertsAfter(importId, Lines.of(decodeChange(change)))),
  ]);
}

/** Tells the Operators which Orders the shop cannot fill. */
export async function alertAboutShortages(container: MedusaContainer): Promise<void> {
  const shortages = await readShortages(container);
  if (shortages.length > 0) {
    const operators = await readOperators(container);
    await send(
      container,
      shortages.flatMap((shortage) => alertsAboutShortage(shortage, operators)),
    );
  }
}

/** Tells the Operators which Orders do not get on with Odoo. */
export async function alertAboutOrders(container: MedusaContainer): Promise<void> {
  const problems = await readOrderProblems(container);
  if (problems.length > 0) {
    const operators = await readOperators(container);
    await send(
      container,
      problems.flatMap((problem) => alertsAboutOrder(problem, operators)),
    );
  }
}
