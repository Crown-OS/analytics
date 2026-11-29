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

export function ServedBreakdown({
  items,
  dimensionLabel,
  renderIcon,
  isPending,
  isPlaceholderData,
}: {
  items: ServedBreakdownItem[] | undefined;
  dimensionLabel: string;
  renderIcon: (name: string) => ReactNode;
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
      {
        key: "served",
        renderLabel: () => "Downloads",
        renderCell: (row) => (
          <MetricValueWrapper>
            <span title={numberLongFormatter(row.served)}>
              {numberShortFormatter(row.served)}
            </span>
          </MetricValueWrapper>
        ),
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
  }, [rows, total, dimensionLabel, renderIcon]);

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
