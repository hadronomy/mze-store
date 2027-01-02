import type { MedusaContainer } from "@medusajs/framework/types";
import type {
  OdooResponse,
  OdooStatus,
  OrdersStatus,
  StockStatus,
  Stretch,
  TaxGap,
} from "~/api/admin/odoo/types";
import { readOperators } from "~/catalog/operators";
import { readCheckout } from "~/checkout/read-settings";
import { placesOf } from "~/checkout/settings";
import { readUntaxed } from "~/checkout/untaxed";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import type { Contact } from "~/modules/odoo/service";
import { numbersOf, readOrderProblems } from "~/orders/problems";
import { isBlind } from "~/stock/reading";
import { readShortages } from "~/stock/shortages";
import { CHECK_EVERY_MS, nextCheckAfter } from "./schedule";

const DAY_MS = 24 * 60 * 60 * 1000;

/** How the connection is now, and how the last 24 hours were. */
export async function readOdoo(container: MedusaContainer): Promise<OdooResponse> {
  const odoo = container.resolve<OdooModuleService>(ODOO_MODULE);
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const now = new Date();
  const from = new Date(now.getTime() - DAY_MS);
  const [contacts, changes, latestImport, stock, orders, gaps] = await Promise.all([
    odoo.contactsSince(from),
    catalog.changesSince(from),
    catalog.latestImport(),
    describeStock(container, now),
    describeOrders(container, now),
    describeTaxGaps(container),
  ]);
  const status = await describeStatus(
    container,
    odoo.connection.apiKey !== undefined,
    contacts.find(({ ended_at }) => ended_at === null),
  );
  const isFollowing = status.state !== "off" && status.state !== "not connected";

  return {
    status,
    is_checking: latestImport?.state === "running",
    next_check_at: isFollowing ? nextCheckAfter(now).toISOString() : null,
    latest_change: changes.latest,
    stock,
    orders,
    tax_gaps: gaps,
    day: {
      from: from.toISOString(),
      until: now.toISOString(),
      check_every_ms: CHECK_EVERY_MS,
      stretches: contacts.map((contact) => stretchOf(contact, from, now)),
      changes: changes.since,
    },
  };
}

async function describeStock(container: MedusaContainer, now: Date): Promise<StockStatus> {
  const odoo = container.resolve<OdooModuleService>(ODOO_MODULE);
  const known = await odoo.stock();
  const state = known.read_at === null ? "unread" : isBlind(known, now) ? "blind" : "following";
  const [shortages, stopped] = await Promise.all([
    readShortages(container),
    state === "blind" ? odoo.countStopped(known.keep_back) : 0,
  ]);

  return {
    state,
    // A signal can only come with a change, so a quiet night is not a broken signal.
    is_live:
      known.signalled_at !== null &&
      (known.changed_at?.getTime() ?? 0) - known.signalled_at.getTime() < DAY_MS,
    read_at: known.read_at?.toISOString() ?? null,
    reason: known.reason,
    latest_change:
      known.changed_at === null
        ? null
        : { at: known.changed_at.toISOString(), variant_count: known.changed_count },
    keep_back: known.keep_back,
    uncounted_count: known.uncounted_count,
    stopped_count: stopped,
    shortages: shortages.map((shortage) => ({
      id: shortage.id,
      order_id: shortage.orderId,
      order_number: shortage.orderNumber,
      product: shortage.product,
      needs: shortage.needs,
      has: shortage.has,
    })),
  };
}

async function describeOrders(container: MedusaContainer, now: Date): Promise<OrdersStatus> {
  const odoo = container.resolve<OdooModuleService>(ODOO_MODULE);
  const [[latest], waiting, problems] = await Promise.all([
    odoo.listSyncRecords({ state: "accepted" }, { order: { accepted_at: "DESC" }, take: 1 }),
    odoo.listSyncRecords({ state: "waiting" }, { select: ["order_id"] }),
    readOrderProblems(container, now),
  ]);
  const numbers = await numbersOf(container, latest ? [latest.order_id] : []);

  return {
    latest: latest?.accepted_at
      ? {
          at: latest.accepted_at.toISOString(),
          order_number: numbers.get(latest.order_id) ?? 0,
        }
      : null,
    waiting_count: new Set(waiting.map(({ order_id: id }) => id)).size,
    problems: problems.map(({ orderId, orderNumber, what, kind, count, reason }) => ({
      order_id: orderId,
      order_number: orderNumber,
      what,
      kind,
      count,
      reason,
    })),
  };
}

/** The Untaxed Provinces where the shop wants to deliver. */
async function describeTaxGaps(container: MedusaContainer): Promise<ReadonlyArray<TaxGap>> {
  const untaxed = await readUntaxed(container);
  if (untaxed.length === 0) {
    return [];
  }
  const { response } = await readCheckout(container);

  return [...Map.groupBy(untaxed, ({ reason }) => reason)].flatMap(([reason, group]) => {
    const places = placesOf(
      response.settings.zones,
      group.map(({ province }) => province),
    );

    return places.length === 0 ? [] : { reason, places };
  });
}

async function describeStatus(
  container: MedusaContainer,
  isConnected: boolean,
  current: Contact | undefined,
): Promise<OdooStatus> {
  if (!isConnected) {
    return { state: "not connected" };
  }
  if (current === undefined) {
    return { state: "unknown" };
  }
  const { state, seen_at, reason, operator_id, undid } = current;
  const since = current.since.toISOString();
  const checked_at = seen_at.toISOString();
  switch (state) {
    case "off": {
      const operators = await readOperators(container, operator_id === null ? [] : [operator_id]);
      return {
        state,
        since,
        operator: operators.get(operator_id ?? "") ?? null,
        is_undo: undid !== null,
      };
    }
    case "answered":
      return { state, since, checked_at };
    case "silent":
    case "stuck":
      return { state, since, checked_at, reason: reason ?? "" };
  }
}

const stretchOf = (
  { state, since, seen_at, ended_at }: Contact,
  from: Date,
  now: Date,
): Stretch => ({
  state,
  from: (since < from ? from : since).toISOString(),
  until: (ended_at ?? (state === "off" ? now : seen_at)).toISOString(),
});
