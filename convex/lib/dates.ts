import { appError } from "./errors";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's calendar date in UTC, as YYYY-MM-DD. */
export function utcToday(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number) {
  return utcToday(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** Rejects malformed and impossible dates such as 2026-02-31. */
export function assertDate(value: string) {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? Date.parse(`${value}T00:00:00Z`)
    : NaN;
  if (Number.isNaN(time) || utcToday(time) !== value) {
    throw appError("INVALID", "Please enter valid dates.");
  }
}
