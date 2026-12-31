export type Money = (amount: number) => string;

/** Prices as the browser of the Operator writes them. */
export const moneyIn = (currency: string): Money => {
  const format = new Intl.NumberFormat([], { style: "currency", currency });

  return (amount) => format.format(amount);
};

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

export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;
