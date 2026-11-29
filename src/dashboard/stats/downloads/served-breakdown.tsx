import { type ReactNode, useMemo } from "react";
import {
  numberLongFormatter,
  numberShortFormatter,
} from "../../util/number-formatter";
import { type ColumnConfiguration, MetricValueWrapper } from "../breakdowns";
import {
  Bar,
  DEFAULT_METRIC_COLUMN_WIDTH,
  IndexBreakdownRenderer,
  MIN_HEIGHT,
} from "../reports/index-breakdown";
import type { ServedBreakdownItem } from "./downloads-api";

const MAX_ITEMS = 9;
export const DOWNLOADS_BAR_COLOR = "bg-indigo-50 group-hover/row:bg-indigo-100";

const formattedCount = (count: number) => (
  <MetricValueWrapper>
    <span title={numberLongFormatter(count)}>
      {numberShortFormatter(count)}
    </span>
  </MetricValueWrapper>
);

const clicksColumn = (
  clicks: Map<string, number>,
): ColumnConfiguration<ServedBreakdownItem> => ({
  key: "clicks",
  renderLabel: () => "Clicks",
  renderCell: (row) => formattedCount(clicks.get(row.name) ?? 0),
  width: DEFAULT_METRIC_COLUMN_WIDTH,
  align: "right",
});

export function ServedBreakdown({
  items,
  dimensionLabel,
  renderIcon,
  clicks,
  isPending,
  isPlaceholderData,
}: {
  items: ServedBreakdownItem[] | undefined;
  dimensionLabel: string;
  renderIcon: (name: string) => ReactNode;
  clicks?: Map<string, number>;
  isPending: boolean;
  isPlaceholderData: boolean;
}) {
  const rows = useMemo(
    () =>
      [...(items ?? [])]
        .sort((a, b) => b.served - a.served)
        .slice(0, MAX_ITEMS),
    [items],
  );
  const total = useMemo(
    () => (items ?? []).reduce((sum, item) => sum + item.served, 0),
    [items],
  );

  const columns = useMemo((): ColumnConfiguration<ServedBreakdownItem>[] => {
    const max = Math.max(1, ...rows.map((row) => row.served));
    return [
      {
        key: "dimension",
        renderLabel: () => dimensionLabel,
        renderCell: (row) => (
          <Bar
            barWidthPercent={(row.served / max) * 100}
            className={DOWNLOADS_BAR_COLOR}
          >
            <span className="flex items-center md:truncate">
              {renderIcon(row.name)}
              <span className="md:truncate">{row.name}</span>
            </span>
          </Bar>
        ),
        align: "left",
      },
      ...(clicks ? [clicksColumn(clicks)] : []),
      {
        key: "served",
        renderLabel: () => "Downloads",
        renderCell: (row) => formattedCount(row.served),
        width: DEFAULT_METRIC_COLUMN_WIDTH,
        align: "right",
      },
      {
        key: "share",
        renderLabel: () => "%",
        renderCell: (row) => (
          <MetricValueWrapper className="text-gray-500! dark:text-gray-400!">
            {total ? `${Math.round((row.served / total) * 100)}%` : "-"}
          </MetricValueWrapper>
        ),
        width: DEFAULT_METRIC_COLUMN_WIDTH,
        align: "right",
        hideOnMobile: true,
      },
    ];
  }, [rows, total, dimensionLabel, renderIcon, clicks]);

  return (
    <div className="w-full" style={{ minHeight: `${MIN_HEIGHT}px` }}>
      <IndexBreakdownRenderer<ServedBreakdownItem>
        rows={rows}
        columns={columns}
        getDimensionValue={(row) => row.name}
        isPending={isPending}
        isPlaceholderData={isPlaceholderData}
        isRealtimeSilentUpdate={false}
      />
    </div>
  );
}
