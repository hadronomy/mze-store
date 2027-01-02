import type { ErasureLine, OpenErasure, PersonalDataResponse } from "../../erasure/types";
import { formatDate, formatDateInside, plural } from "./format";

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** “Order 997856”, “Orders 829908 and 997856”. */
export const ordersIn = (numbers: ReadonlyArray<number>): string =>
  `${numbers.length === 1 ? "Order" : "Orders"} ${list.format(numbers.map(String))}`;

/** “3 Orders, 1 Cart and 9 emails”. Nothing when the shop has nothing. */
export function summaryOf({ has }: PersonalDataResponse): string | undefined {
  const parts = [
    { count: has.orders, one: "Order" },
    { count: has.carts, one: "Cart" },
    { count: has.emails, one: "email" },
  ].flatMap(({ count, one }) => (count > 0 ? [plural(count, one)] : []));
  if (parts.length > 0) {
    return list.format(parts);
  }

  return Object.values(has).some((count) => count > 0) ? "A name and an email" : undefined;
}

/** What an Erasure takes, for the dialog before it. */
export const goesOf = ({ has }: PersonalDataResponse): string =>
  list
    .format([
      ...(has.account > 0 ? ["Account"] : []),
      "name",
      "phone",
      "addresses",
      ...(has.emails > 0 ? [plural(has.emails, "email")] : []),
      ...(has.carts > 0 ? [plural(has.carts, "Cart")] : []),
    ])
    .replace(/^./u, (letter) => letter.toUpperCase());

export const staysOf = ({ has }: PersonalDataResponse): string =>
  has.orders > 0
    ? `${plural(has.orders, "Order")} without the buyer, the Invoices in Odoo, and a closed copy for a judge`
    : "Nothing";

export const whenOf = ({ would_go_at: day, open_orders: open }: PersonalDataResponse): string =>
  open.length === 0
    ? formatDate(day)
    : `${formatDate(day)}, or later: ${open.length > 2 ? plural(open.length, "Order") : ordersIn(open)} must end first`;

/** When the person goes, as far as anybody knows. */
export const waitOf = ({ state, due_at: due, waits_for: waitsFor }: OpenErasure): string => {
  if (state === "working") {
    return "Not finished, tries again each hour";
  }
  if (Date.parse(due) > Date.now()) {
    return `Goes on ${formatDateInside(due)}`;
  }

  if (waitsFor.length === 0) {
    return "Goes within the hour";
  }

  return `Waits for ${waitsFor.length > 2 ? plural(waitsFor.length, "Order") : ordersIn(waitsFor)}`;
};

export const stateOf = ({ state, ended_at: ended, ...line }: ErasureLine): string => {
  switch (state) {
    case "waiting":
    case "working":
      return waitOf({ ...line, state });
    case "done":
      return ended === null ? "Done" : `Done ${formatDateInside(ended)}`;
    case "stopped":
      return ended === null ? "Stopped" : `Stopped ${formatDateInside(ended)}`;
  }
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The day that the law gives, and whether it is close. Nothing when the shop answered. */
export const answerOf = ({ state, answer_by: day }: ErasureLine) =>
  state === "waiting" || state === "working"
    ? { day: formatDate(day), isClose: Date.parse(day) - Date.now() < WEEK_MS }
    : undefined;
