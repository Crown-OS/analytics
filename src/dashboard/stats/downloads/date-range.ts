import dayjs from "dayjs";
import type { DateRange } from "./downloads-api";

const toNaiveDate = (isoDateTime: string) => isoDateTime.slice(0, 10);

export function toDateRange([from, to]: [string, string]): DateRange {
  return [toNaiveDate(from), toNaiveDate(to)];
}

export function eachDay([from, to]: DateRange): string[] {
  const days: string[] = [];
  const last = dayjs(to);
  for (
    let day = dayjs(from);
    !day.isAfter(last, "day");
    day = day.add(1, "day")
  ) {
    days.push(day.format("YYYY-MM-DD"));
  }
  return days;
}
