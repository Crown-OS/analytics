import classNames from "classnames";
import {
  numberLongFormatter,
  numberShortFormatter,
} from "../../util/number-formatter";

export type DownloadsStat = {
  name: string;
  value: number | null;
  format?: "number" | "percentage";
  hint?: string;
};

function formatValue({ value, format = "number" }: DownloadsStat): string {
  if (value === null) {
    return "-";
  }
  return format === "percentage"
    ? `${Math.round(value)}%`
    : numberShortFormatter(value);
}

export function DownloadsStats({ stats }: { stats: DownloadsStat[] }) {
  return (
    <div className="flex flex-wrap -mx-4">
      {stats.map((stat, index) => (
        <div
          key={stat.name}
          title={
            stat.hint ??
            (stat.value === null ? undefined : numberLongFormatter(stat.value))
          }
          className={classNames(
            "lg:flex-1 px-4 w-1/2 my-2 lg:w-auto select-none",
            {
              "lg:border-l border-gray-200 dark:border-gray-750": index > 0,
              "border-r lg:border-r-0": index % 2 === 0,
            },
          )}
        >
          <div className="flex flex-col gap-y-1 p-2 -mx-2">
            <div className="text-xs font-semibold uppercase whitespace-nowrap text-gray-500 dark:text-gray-400">
              {stat.name}
            </div>
            <p className="font-semibold text-[1.2rem] text-gray-900 dark:text-gray-100">
              {formatValue(stat)}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
