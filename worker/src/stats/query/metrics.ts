import type { Metric } from "./types";

export type MetricValue = number | null;

const FLOAT_METRICS = new Set<Metric>([
  "views_per_visit",
  "bounce_rate",
  "percentage",
  "conversion_rate",
  "group_conversion_rate",
]);

const NULL_METRICS = new Set<Metric>([
  "visit_duration",
  "exit_rate",
  "scroll_depth",
  "time_on_page",
]);

export function defaultValue(metric: Metric): MetricValue {
  if (NULL_METRICS.has(metric)) return null;
  return FLOAT_METRICS.has(metric) ? 0.0 : 0;
}

const roundHalfAway = (value: number) =>
  Math.sign(value) * Math.round(Math.abs(value));

export const roundTo = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return roundHalfAway(Number((value * factor).toPrecision(15))) / factor;
};

export function percentChange(
  oldValue: MetricValue,
  newValue: MetricValue,
): MetricValue {
  if (oldValue === null || newValue === null) return null;
  if (oldValue === 0 && newValue > 0) return 100;
  if (oldValue === 0 && newValue < 0) return -100;
  if (oldValue === 0) return 0;
  return roundHalfAway(((newValue - oldValue) / oldValue) * 100);
}

export function calculateChange(
  metric: Metric,
  oldValue: MetricValue,
  newValue: MetricValue,
): MetricValue {
  switch (metric) {
    case "conversion_rate":
      return oldValue === null || newValue === null
        ? null
        : roundTo(newValue - oldValue, 1);
    case "exit_rate":
      return oldValue === null || newValue === null
        ? null
        : roundTo(newValue - oldValue, 1);
    case "bounce_rate":
      return oldValue !== null && newValue !== null && oldValue > 0
        ? newValue - oldValue
        : null;
    default:
      return percentChange(oldValue, newValue);
  }
}
