import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type { ActivityQuery } from "~/api/admin/access/schema";
import type { ActivityResponse, Event } from "./types";
import { ACCESS_MODULE } from "~/modules/access";
import type { StoredEvent } from "~/modules/access/service";
import { AccessDetail } from "./detail";
import { Shop } from "./shop";
import type { AbilityId } from "./shop";

/** What moves money, or decides how much a Shopper pays. */
const MONEY = [
  "orders.refund",
  "products.make",
  "checkout.change",
  "promotions.change",
  "settings.shop",
] satisfies ReadonlyArray<AbilityId>;

const ABOUT = {
  everything: {},
  access: { $or: [{ ability: "settings.access" }, { who_kind: "pocket-id" }] },
  money: { ability: MONEY },
} as const;

/** What happened in the admin, the newest first. */
export async function readActivity(
  container: MedusaContainer,
  { about, offset, limit }: ActivityQuery,
): Promise<ActivityResponse> {
  const access = container.resolve(ACCESS_MODULE);
  const [[events, count], latest] = await Promise.all([
    access.listAndCountAccessEvents(ABOUT[about], {
      order: { at: "DESC", id: "DESC" },
      skip: offset,
      take: limit,
    }),
    access.latestPolicy(),
  ]);
  const subjects = await subjectsOf(container, events);

  return {
    count,
    events: events.map((event) => readEvent(event, subjects, latest?.version)),
  };
}

const PAGES = /^\/admin\/(?<page>orders|products|customers|promotions)\/(?<id>\w+_\w+)/u;

const targetOf = ({ path }: StoredEvent) => PAGES.exec(path)?.groups;

/** The number of an Order and the title of a Product, as they are today. A record that is gone has no subject. */
async function subjectsOf(
  container: MedusaContainer,
  events: ReadonlyArray<StoredEvent>,
): Promise<ReadonlyMap<string, string>> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const idsOf = (page: string) => [
    ...new Set(
      events.flatMap((event) => {
        const target = targetOf(event);
        return target?.["page"] === page ? [target["id"] ?? ""] : [];
      }),
    ),
  ];
  const [{ data: orders }, { data: products }] = await Promise.all([
    query.graph({
      entity: "order",
      fields: ["id", "display_id"],
      filters: { id: idsOf("orders") },
    }),
    query.graph({ entity: "product", fields: ["id", "title"], filters: { id: idsOf("products") } }),
  ]);

  return new Map([
    ...orders.map(({ id, display_id }) => [id, `Order ${display_id}`] as const),
    ...products.map(({ id, title }) => [id, title] as const),
  ]);
}

function readEvent(
  event: StoredEvent,
  subjects: ReadonlyMap<string, string>,
  version: number | undefined,
): Event {
  const detail = AccessDetail.safeParse(event.detail).data ?? null;
  const target = targetOf(event);
  const label = subjects.get(target?.["id"] ?? "");

  return {
    id: event.id,
    at: event.at.toISOString(),
    who: { name: event.who_name, kind: event.who_kind },
    ability: Shop.ids.find((id) => id === event.ability) ?? null,
    method: event.method,
    path: event.path,
    detail,
    subject: label === undefined ? null : { label, to: `/${target?.["page"]}/${target?.["id"]}` },
    can_undo:
      (detail?.what === "policy" || detail?.what === "undone") && detail.version === version,
  };
}
