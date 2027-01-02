import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { nameOf } from "~/access/overview";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";
import { findPerson } from "./find";
import { openOrdersIn } from "./open-orders";
import { Receipt } from "./places";
import { dueAfter, readOpenErasure } from "./requests";
import { traceOf } from "./trace";
import type { ErasuresResponse, PersonalDataResponse } from "./types";

/** What the shop has about the person behind a Customer, in numbers. */
export async function readPersonalData(
  container: MedusaContainer,
  customerId: string,
): Promise<PersonalDataResponse> {
  const trace = await traceOf(container, customerId);
  const [person, openOrders, erasure] = await Promise.all([
    findPerson(container, trace),
    openOrdersIn(container, trace.orders),
    readOpenErasure(container, customerId),
  ]);

  return {
    has: Receipt.parse(Object.fromEntries(person.map(({ place, found }) => [place, found.length]))),
    open_orders: openOrders,
    would_go_at: dueAfter(new Date()).toISOString(),
    erasure,
  };
}

/** One month, as article 12.3 of the GDPR counts it. */
const answerBy = (askedAt: Date) => {
  const day = new Date(askedAt);
  day.setUTCMonth(day.getUTCMonth() + 1);

  return day.toISOString();
};

/** Every request, the newest first. It is the register that shows that the shop answered. */
export async function readErasures(
  container: MedusaContainer,
  page: { readonly skip: number; readonly take: number },
): Promise<ErasuresResponse> {
  const erasure = container.resolve<ErasureModuleService>(ERASURE_MODULE);
  const [requests, count] = await erasure.listAndCountErasureRequests(
    {},
    { ...page, order: { asked_at: "DESC" } },
  );
  const [customers, operators, sealed, [, copies]] = await Promise.all([
    container
      .resolve(Modules.CUSTOMER)
      .listCustomers(
        { id: requests.map(({ customer_id: id }) => id) },
        { select: ["id", "email"] },
      ),
    container
      .resolve(Modules.USER)
      .listUsers({ id: requests.flatMap(({ operator_id: id }) => id ?? []) }),
    erasure.listSealedCopies({ key: requests.map(({ id }) => id) }, { select: ["key"] }),
    erasure.listAndCountSealedCopies({}, { select: ["id"], take: 1 }),
  ]);
  const emails = new Map(customers.map(({ id, email }) => [id, email]));
  const names = new Map(operators.map((operator) => [operator.id, nameOf(operator)]));
  const keys = new Set(sealed.map(({ key }) => key));

  return {
    erasures: await Promise.all(
      requests.map(async (request) => ({
        id: request.id,
        state: request.state,
        customer_id: request.customer_id,
        email: request.state === "done" ? null : (emails.get(request.customer_id) ?? null),
        by: request.operator_id && (names.get(request.operator_id) ?? "An Operator"),
        asked_at: request.asked_at.toISOString(),
        due_at: request.due_at.toISOString(),
        answer_by: answerBy(request.asked_at),
        ended_at: request.ended_at?.toISOString() ?? null,
        waits_for:
          request.state === "waiting"
            ? await openOrdersIn(container, (await traceOf(container, request.customer_id)).orders)
            : [],
        has_copy: keys.has(request.id),
      })),
    ),
    count,
    copies,
  };
}
