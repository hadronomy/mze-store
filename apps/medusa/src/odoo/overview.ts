import type { MedusaContainer } from "@medusajs/framework/types";
import type { OdooResponse, OdooStatus, Stretch } from "~/api/admin/odoo/types";
import { readOperators } from "~/catalog/operators";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import type { Contact } from "~/modules/odoo/service";
import { CHECK_EVERY_MS, nextCheckAfter } from "./schedule";

const DAY_MS = 24 * 60 * 60 * 1000;

/** How the connection is now, and how the last 24 hours were. */
export async function readOdoo(container: MedusaContainer): Promise<OdooResponse> {
  const odoo = container.resolve<OdooModuleService>(ODOO_MODULE);
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const now = new Date();
  const from = new Date(now.getTime() - DAY_MS);
  const [contacts, changes, latestImport] = await Promise.all([
    odoo.contactsSince(from),
    catalog.changesSince(from),
    catalog.latestImport(),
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
    day: {
      from: from.toISOString(),
      until: now.toISOString(),
      check_every_ms: CHECK_EVERY_MS,
      stretches: contacts.map((contact) => stretchOf(contact, from, now)),
      changes: changes.since,
    },
  };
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
