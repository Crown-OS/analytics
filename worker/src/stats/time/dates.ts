import type { Day } from "../query/types";

export const DAY = 86400;

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

export const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export const dayStart = (day: Day) => Date.parse(`${day}T00:00:00Z`) / 1000;
export const dayEnd = (day: Day) => dayStart(day) + DAY - 1;
export const toDay = (seconds: number): Day =>
  new Date(seconds * 1000).toISOString().slice(0, 10);

export const addDays = (day: Day, n: number) => toDay(dayStart(day) + n * DAY);

export const diffDays = (a: Day, b: Day) =>
  Math.round((dayStart(a) - dayStart(b)) / DAY);

const parts = (day: Day) =>
  day.split("-").map(Number) as [number, number, number];

const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const makeDay = (year: number, month: number, date: number) =>
  `${pad(year, 4)}-${pad(month)}-${pad(date)}`;

export function addMonths(day: Day, n: number) {
  const [year, month, date] = parts(day);
  const index = year * 12 + (month - 1) + n;
  const newYear = Math.floor(index / 12);
  const newMonth = (index % 12) + 1;
  return makeDay(
    newYear,
    newMonth,
    Math.min(date, daysInMonth(newYear, newMonth)),
  );
}

export const addYears = (day: Day, n: number) => addMonths(day, 12 * n);

export function beginningOfMonth(day: Day) {
  const [year, month] = parts(day);
  return makeDay(year, month, 1);
}

export function endOfMonth(day: Day) {
  const [year, month] = parts(day);
  return makeDay(year, month, daysInMonth(year, month));
}

export const beginningOfYear = (day: Day) => `${day.slice(0, 4)}-01-01`;
export const endOfYear = (day: Day) => `${day.slice(0, 4)}-12-31`;

export const dayOfWeek = (day: Day) => {
  const weekday = new Date(dayStart(day) * 1000).getUTCDay();
  return weekday === 0 ? 7 : weekday;
};

export const beginningOfWeek = (day: Day) => addDays(day, 1 - dayOfWeek(day));

export function diffMonths(later: Day, earlier: Day) {
  const [y2, m2, d2] = parts(later);
  const [y1, m1, d1] = parts(earlier);
  const months = (y2 - y1) * 12 + (m2 - m1);
  return d2 < d1 ? months - 1 : months;
}

export function formatDateTime(seconds: number) {
  const iso = new Date(seconds * 1000).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)}`;
}

export const toIso = (seconds: number) =>
  `${new Date(seconds * 1000).toISOString().slice(0, 19)}Z`;

export function parseDateTime(value: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(
      value,
    )
  )
    return null;
  const ms = Date.parse(value.replace(" ", "T"));
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}

export function parseNaiveDateTime(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value))
    return null;
  const ms = Date.parse(`${value.replace(" ", "T")}Z`);
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}
