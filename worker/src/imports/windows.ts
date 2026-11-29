import { addDays, diffDays } from "../stats/time/dates";

export type Window = [from: string, to: string];

export function dateWindows(
  from: string,
  to: string,
  maxDays: number,
): Window[] {
  const windows: Window[] = [];
  for (let start = from; start <= to; start = addDays(start, maxDays)) {
    const end = addDays(start, maxDays - 1);
    windows.push([start, end < to ? end : to]);
  }
  return windows;
}

export async function fetchComplete<T>(
  window: Window,
  limit: number,
  fetchWindow: (window: Window) => Promise<T[]>,
): Promise<T[]> {
  const rows = await fetchWindow(window);
  if (rows.length < limit) return rows;
  const [from, to] = window;
  if (from === to)
    throw new Error(
      `more than ${limit} groups on ${from}; cannot split further`,
    );
  const middle = addDays(from, Math.floor(diffDays(to, from) / 2));
  return [
    ...(await fetchComplete([from, middle], limit, fetchWindow)),
    ...(await fetchComplete([addDays(middle, 1), to], limit, fetchWindow)),
  ];
}
