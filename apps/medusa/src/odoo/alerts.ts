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
import { readShortages } from "~/stock/shortages";
import type { Shortage } from "~/stock/shortages";
import { CHECK_EVERY_MS } from "./schedule";

const HOUR_MS = 60 * 60 * 1000;

/** The clock of the shop, because the people who read this stand under it. */
const time = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Atlantic/Canary",
});

/** What each problem means, and how long it lasts before it is worth an email. */
const PROBLEM = {
  silent: {
    title: "Odoo no responde",
    advice:
      "No tienes que hacer nada. La tienda en línea sigue vendiendo y vuelve a preguntar a Odoo. A los 15 minutos deja de vender lo que tiene pocas unidades, y cuando Odoo responde lo vuelve a vender.",
    emailAfterMs: HOUR_MS,
  },
  stuck: {
    title: "El catálogo no se actualiza desde Odoo",
    advice:
      "Alguien tiene que corregir el error. Mientras tanto, la tienda en línea sigue vendiendo con los datos que ya tiene.",
    // Until the second check, a restart in the middle of the first one can be the cause.
    emailAfterMs: CHECK_EVERY_MS / 2,
  },
} as const;

type Alert = CreateNotificationDTO & { readonly idempotency_key: string };

export const bell = (key: string, title: string, description: string): Alert => ({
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
            `${title} desde el ${time.format(since)}.`,
            advice,
            ...(reason ? [`Última comprobación: «${reason}»`] : []),
          ],
          link: {
            name: "Abrir la página de Odoo",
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
  const { orderNumber, product, needs, has } = shortage;
  const title = `Faltan unidades para el pedido ${orderNumber}`;
  const key = `shortage:${shortage.id}`;
  const missing = `${product}: el pedido necesita ${needs} y en la tienda hay ${has}.`;

  return [
    bell(key, title, missing),
    ...emails(key, operators, {
      subject: title,
      paragraphs: [
        `${missing} Se vendió en la tienda casi al mismo tiempo.`,
        "Busca las unidades que faltan. Si no las encuentras, cancela el pedido y devuelve el dinero.",
      ],
      link: {
        name: `Abrir el pedido ${orderNumber}`,
        href: new URL(`/app/orders/${shortage.orderId}`, ENV.MEDUSA_URL).href,
      },
    }),
  ];
};

const REFUSED = {
  order: "el pedido",
  parcel: "un paquete del pedido",
  cancellation: "la cancelación del pedido",
  refund: "el reembolso del pedido",
} as const satisfies Record<OrderProblem["kind"], string>;

/** What each problem of an Order is called, and what a person can do about it. */
const ORDER_PROBLEM = {
  refused: {
    title: ({ kind, orderNumber }) => `Odoo rechazó ${REFUSED[kind]} ${orderNumber}`,
    advice:
      "Corrige el problema en Odoo o en la tienda. Después, abre el pedido y pulsa «Try again».",
  },
  late: {
    title: ({ count, orderNumber }) =>
      count === 1
        ? `El pedido ${orderNumber} sigue sin llegar a Odoo`
        : `${count} pedidos siguen sin llegar a Odoo`,
    advice:
      "Revisa en Odoo qué lo impide. La tienda vuelve a intentarlo cada pocos minutos, y Odoo responde a todo lo demás.",
  },
  undelivered: {
    title: ({ count, orderNumber }) =>
      count === 1
        ? `La factura del pedido ${orderNumber} no le llegó al cliente`
        : `${count} facturas no llegaron a sus clientes`,
    advice:
      "Revisa la dirección de correo electrónico del pedido. La tienda vuelve a intentarlo con la dirección que tenga en ese momento.",
  },
} as const satisfies Record<
  OrderProblem["what"],
  { readonly title: (problem: OrderProblem) => string; readonly advice: string }
>;

/** Somebody paid, and has no Invoice. That cannot wait for the next look at the admin. */
export const alertsAboutOrder = (
  problem: OrderProblem,
  operators: ReadonlyArray<Operator>,
): ReadonlyArray<Alert> => {
  const { key, what, reason, orderId, orderNumber } = problem;
  const { title: titleOf, advice } = ORDER_PROBLEM[what];
  const title = titleOf(problem);

  return [
    bell(key, title, reason || advice),
    ...emails(key, operators, {
      subject: title,
      paragraphs: [`${title}.`, ...(reason ? [`Último intento: «${reason}»`] : []), advice],
      link: {
        name: `Abrir el pedido ${orderNumber}`,
        href: new URL(`/app/orders/${orderId}`, ENV.MEDUSA_URL).href,
      },
    }),
  ];
};

/** Odoo is silent, and more Variants just left the shop. One bell for each silence is enough. */
export const alertAboutBlindness = (stoppedCount: number, readAt: Date): Alert =>
  bell(
    `blind:${readAt.toISOString()}`,
    stoppedCount === 1
      ? "1 variante con pocas unidades no está a la venta"
      : `${stoppedCount} variantes con pocas unidades no están a la venta`,
    "Odoo no dice qué se vende en la caja, y puede que ya no queden. Vuelven solas cuando Odoo responde.",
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
          waiting === 1 ? "1 cambio espera tu revisión" : `${waiting} cambios esperan tu revisión`,
          "Odoo pide algo que la tienda no hace sin ti. Míralo en Products > Catalog.",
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
