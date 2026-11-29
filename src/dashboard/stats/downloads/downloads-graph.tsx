import classNames from "classnames";
import type * as d3 from "d3";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  type Datum,
  Graph,
  type PointerHandler,
  type SeriesConfig,
} from "../../components/graph";
import { GraphTooltipWrapper } from "../../components/graph-tooltip";
import { formatDay, formatDayShort, parseNaiveDate } from "../../util/date";
import {
  numberLongFormatter,
  numberShortFormatter,
} from "../../util/number-formatter";
import { tooltipClassName } from "../../util/tooltip";
import { MIN_HEIGHT } from "../reports/index-breakdown";
import { DOWNLOAD_SERIES, type DownloadsPoint } from "./downloads-series";

type DownloadsYValues = Readonly<[number | null, number | null]>;

const HEIGHT = MIN_HEIGHT;
const MARGIN = { top: 16, right: 4, bottom: 32, left: 16 };
const HOVER_BUFFER = 4;

const sharedPathClass =
  "fill-none stroke-2 [stroke-linecap:round] [stroke-linejoin:round]";
const sharedDotClass =
  "opacity-0 group-data-active:opacity-100 transition-opacity duration-100";

const GRADIENTS = DOWNLOAD_SERIES.map((series) => ({
  id: `downloads-${series.key}-gradient`,
  stopTop: { color: series.gradientColor, opacity: 0.12 },
  stopBottom: { color: series.gradientColor, opacity: 0 },
}));

const SETTINGS = DOWNLOAD_SERIES.map(
  (series, index): SeriesConfig => ({
    lines: [{ lineClassName: classNames(sharedPathClass, series.strokeClass) }],
    underline: { gradientId: GRADIENTS[index].id },
    dot: { dotClassName: classNames(sharedDotClass, series.dotFillClass) },
  }),
) as unknown as [SeriesConfig, SeriesConfig];

const yFormat = (value: d3.NumberValue) => numberShortFormatter(Number(value));

function toGraphData(points: DownloadsPoint[]): Datum<DownloadsYValues>[] {
  const showYear =
    points.length > 0 &&
    points[0].date.slice(0, 4) !== points[points.length - 1].date.slice(0, 4);
  return points.map((point) => ({
    values: [point.served, point.clicks] as const,
    xLabel: formatDayShort(parseNaiveDate(point.date), showYear),
  }));
}

export function DownloadsGraph({
  width,
  points,
}: {
  width: number;
  points: DownloadsPoint[];
}) {
  const [selected, setSelected] = useState<{ index: number; x: number } | null>(
    null,
  );
  const tooltipRef = useRef<HTMLDivElement>(null);
  const data = useMemo(() => toGraphData(points), [points]);
  const annotationsByIndex = useMemo(
    () => points.map(() => ({ count: 0 })),
    [points],
  );
  const yMax = useMemo(
    () => Math.max(1, ...points.flatMap((p) => [p.served ?? 0, p.clicks ?? 0])),
    [points],
  );

  const onPointerMove = useCallback<PointerHandler<DownloadsYValues>>(
    ({ inHoverableArea, closestPoint }) =>
      setSelected(
        inHoverableArea && closestPoint
          ? { index: closestPoint.index, x: closestPoint.x }
          : null,
      ),
    [],
  );
  const clearSelection = useCallback(() => setSelected(null), []);
  const noop = useCallback(() => {}, []);
  const selectedPoint = selected ? points[selected.index] : null;

  return (
    <Graph<DownloadsYValues>
      className=""
      width={width}
      height={HEIGHT}
      hoverBuffer={HOVER_BUFFER}
      marginTop={MARGIN.top}
      marginRight={MARGIN.right}
      marginBottom={MARGIN.bottom}
      defaultMarginLeft={MARGIN.left}
      data={data}
      annotationsByIndex={annotationsByIndex}
      yMax={yMax}
      onPointerEnter={noop}
      onGotPointerCapture={noop}
      onPointerMove={onPointerMove}
      onPointerLeave={clearSelection}
      yFormat={yFormat}
      settings={SETTINGS}
      gradients={GRADIENTS}
      highlightedIndex={selected?.index ?? null}
    >
      {selected && selectedPoint && (
        <GraphTooltipWrapper
          wrapperRef={tooltipRef}
          horizontalAnchor="start"
          verticalAnchor="topEdge"
          x={selected.x}
          y={0}
          minWidth={200}
          maxX={width}
          className={tooltipClassName({
            size: "sm",
            theme: "darker",
            className: "absolute w-max pointer-events-none select-none",
          })}
        >
          <DownloadsTooltip point={selectedPoint} />
        </GraphTooltipWrapper>
      )}
    </Graph>
  );
}

function DownloadsTooltip({ point }: { point: DownloadsPoint }) {
  return (
    <aside className="font-normal flex flex-col gap-2">
      <div className="font-semibold text-xs uppercase whitespace-nowrap">
        {formatDay(parseNaiveDate(point.date), true)}
      </div>
      <div className="flex flex-col">
        {DOWNLOAD_SERIES.map((series) => {
          const value = series.key === "served" ? point.served : point.clicks;
          return (
            <div
              key={series.key}
              className="flex flex-row justify-between items-center"
            >
              <div className="flex items-center mr-4">
                <div
                  className={classNames(
                    "size-2 flex-none mr-2 rounded-full",
                    series.legendClass,
                  )}
                />
                <div className="whitespace-nowrap">{series.label}</div>
              </div>
              <div className="font-bold whitespace-nowrap">
                {value === null ? "-" : numberLongFormatter(value)}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

export const DOWNLOADS_GRAPH_HEIGHT = HEIGHT;
