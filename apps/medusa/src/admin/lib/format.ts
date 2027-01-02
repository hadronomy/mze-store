export type Money = (amount: number) => string;

/** Prices as the browser of the Operator writes them. */
export const moneyIn = (currency: string): Money => {
  const format = new Intl.NumberFormat([], { style: "currency", currency });

  return (amount) => format.format(amount);
};

/** Whether the browser of the Operator writes € before the amount. */
export const isSymbolFirst =
  new Intl.NumberFormat([], { style: "currency", currency: "eur" }).formatToParts(1)[0]?.type ===
  "currency";

const twoDecimals = new Intl.NumberFormat([], {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
});
/** An amount as an Operator types it, without the symbol. */
export const formatAmount = (amount: number): string => twoDecimals.format(amount);

const percent = new Intl.NumberFormat([], { style: "percent", signDisplay: "exceptZero" });
export const formatPercent = (part: number): string => percent.format(part);

const time = new Intl.DateTimeFormat([], { timeStyle: "short" });
const date = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" });
const dateWithYear = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

/** “Today, 09:12”, “Yesterday, 18:40”, “Mar 12, 10:02”. */
export function formatMoment(iso: string, now = new Date()): string {
  const moment = new Date(iso);

  return `${dayOf(moment, now)}, ${time.format(moment)}`;
}

/** “Today”, “Yesterday”, “Mar 12”. */
export const formatDate = (iso: string): string => dayOf(new Date(iso), new Date());

/** “today”, “yesterday”, “Mar 12”, for the middle of a sentence. */
export const formatDateInside = (iso: string): string =>
  formatDate(iso).replace(/^(?:Today|Yesterday)$/u, (day) => day.toLowerCase());

/** “today, 09:12”, “yesterday, 18:40”, “Mar 12, 10:02”, for the middle of a sentence. */
export const formatMomentInside = (iso: string): string =>
  formatMoment(iso).replace(/^(?:Today|Yesterday)/u, (day) => day.toLowerCase());

/** “Since 09:12”, “Since yesterday, 18:40”, “Since Mar 12, 10:02”. */
export function formatSince(iso: string, now = new Date()): string {
  const day = dayOf(new Date(iso), now);
  const moment = time.format(new Date(iso));

  return day === "Today" ? `Since ${moment}` : `Since ${day.replace("Y", "y")}, ${moment}`;
}

/** “since 09:12”, for the middle of a sentence. */
export const formatSinceInside = (iso: string): string => formatSince(iso).replace("S", "s");

function dayOf(moment: Date, now: Date) {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (moment.toDateString() === now.toDateString()) {
    return "Today";
  }
  if (moment.toDateString() === yesterday.toDateString()) {
    return "Yesterday";
  }

  return (moment.getFullYear() === now.getFullYear() ? date : dateWithYear).format(moment);
}

const calendarDay = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });

/** “January 7, 2027”, from a day without a time. */
export const formatDay = (day: string): string => calendarDay.format(new Date(day));

export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

export const formatTime = (moment: Date): string => time.format(moment);

const hour = new Intl.DateTimeFormat([], { hour: "numeric" });
export const formatHour = (moment: Date): string => hour.format(moment);

const distance = new Intl.RelativeTimeFormat("en", { numeric: "always" });
/** “2 minutes ago”, “in 3 minutes”. */
export function formatDistance(iso: string, now = Date.now()): string {
  const minutes = Math.round((Date.parse(iso) - now) / 60_000);
  if (minutes === 0) {
    return Date.parse(iso) > now ? "in a moment" : "just now";
  }

  return Math.abs(minutes) < 90
    ? distance.format(minutes, "minute")
    : distance.format(Math.round(minutes / 60), "hour");
}

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** “Order 997856”, “Orders 829908 and 997856”. */
export const ordersIn = (numbers: ReadonlyArray<number>): string =>
  `${numbers.length === 1 ? "Order" : "Orders"} ${list.format(numbers.map(String))}`;
