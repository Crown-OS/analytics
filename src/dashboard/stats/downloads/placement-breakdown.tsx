import { useCallback } from "react";
import { makeGetCustomPropFilterInfo } from "../modals/props";
import {
  DimensionCellWithBar,
  type DimensionCellWithBarProps,
  IndexBreakdown,
  MIN_HEIGHT,
} from "../reports/index-breakdown";
import { customPropsReportConfig } from "../reports/reports-config";
import { PLACEMENT_PROP } from "./downloads-api";
import { DOWNLOADS_BAR_COLOR } from "./served-breakdown";
import { DOWNLOAD_GOAL_FILTER } from "./use-downloads";

const reportConfig = customPropsReportConfig(PLACEMENT_PROP);
const getFilterInfo = makeGetCustomPropFilterInfo(PLACEMENT_PROP);

export function PlacementBreakdown() {
  const DimensionElement = useCallback(
    (props: DimensionCellWithBarProps) => (
      <DimensionCellWithBar
        {...props}
        barClassName={DOWNLOADS_BAR_COLOR}
        text={props.row.dimensions[0]}
        getFilterInfo={getFilterInfo}
      />
    ),
    [],
  );

  return (
    <div className="w-full" style={{ minHeight: `${MIN_HEIGHT}px` }}>
      <IndexBreakdown
        metrics={["visitors", "events"]}
        dimensions={reportConfig.dimensions}
        dimensionLabel="Placement"
        alwaysOnFilters={[DOWNLOAD_GOAL_FILTER]}
        DimensionElement={DimensionElement}
      />
    </div>
  );
}
