import { parseDate } from "./dates.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function prettyDate(date: string): string {
  const d = new Date(parseDate(date));
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function weekdayName(date: string): string {
  return WEEKDAYS[new Date(parseDate(date)).getUTCDay()] ?? "";
}

export function money(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function hours(n: number): string {
  return `${Number(n.toFixed(1))} h`;
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
