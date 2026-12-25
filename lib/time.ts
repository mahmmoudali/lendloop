"use client";

import { useEffect, useState } from "react";

/** The viewer's calendar date as YYYY-MM-DD. */
export function localDate(time: number) {
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Current time, refreshed every minute so "2 minutes ago" stays true. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function useToday() {
  return localDate(useNow());
}

const dateFormat = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function formatRange(startDate: string, endDate: string) {
  return startDate === endDate
    ? dateFormat.format(new Date(startDate))
    : dateFormat.formatRange(new Date(startDate), new Date(endDate));
}

export function formatDay(date: string) {
  return dateFormat.format(new Date(date));
}

const relativeFormat = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function timeAgo(at: number, now: number) {
  const minutes = Math.round((at - now) / 60_000);
  if (minutes > -1) return "just now";
  if (minutes > -60) return relativeFormat.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours > -24) return relativeFormat.format(hours, "hour");
  return relativeFormat.format(Math.round(hours / 24), "day");
}
