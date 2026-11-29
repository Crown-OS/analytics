import { useCallback, useEffect, useMemo, useState } from "react";
import type { QueryApiResponse } from "../../api";
import LazyLoader from "../../components/lazy-loader";
import type { DashboardState } from "../../dashboard-state";
import { useDashboardStateContext } from "../../dashboard-state-context";
import { useQueryApi } from "../../hooks/use-query-api";
import { useAppNavigate } from "../../navigation/use-app-navigate";
import { useSiteContext } from "../../site-context";
import {
  cleanLabels,
  hasConversionGoalFilter,
  isRealTimeDashboard,
  replaceFilterByPrefix,
} from "../../util/filters";
import { MIN_HEIGHT } from "../reports/index-breakdown";
import {
  BREAKDOWN_REPORTS,
  BreakdownReportKey,
} from "../reports/reports-config";
import { COUNTRIES_BY_TWO_LETTER_CODE } from "./countries";
import { GeolocationNotice } from "./geolocation-notice";
import {
  type CountryData,
  type MetricLabel,
  WorldMapSvg,
} from "./world-map-svg";

function getMetricLabel(dashboardState: DashboardState): MetricLabel {
  if (hasConversionGoalFilter(dashboardState)) {
    return { singular: "conversion", plural: "conversions" };
  }
  if (isRealTimeDashboard(dashboardState)) {
    return { singular: "current visitor", plural: "current visitors" };
  }
  return { singular: "visitor", plural: "visitors" };
}

const WorldMap = ({
  onCountrySelect,
  onDataReady,
}: {
  onCountrySelect: () => void;
  onDataReady: (response: QueryApiResponse) => void;
}) => {
  const navigate = useAppNavigate();
  const site = useSiteContext();
  const { dashboardState } = useDashboardStateContext();
  const [visible, setVisible] = useState(false);

  const metricLabel = useMemo(
    () => getMetricLabel(dashboardState),
    [dashboardState],
  );

  const { apiState, isRealtimeSilentUpdate } = useQueryApi(
    site,
    [
      "visit:country",
      {
        dashboardState,
        reportParams: {
          metrics: ["visitors"],
          dimensions:
            BREAKDOWN_REPORTS[BreakdownReportKey.countries].dimensions,
          alwaysOnFilters:
            BREAKDOWN_REPORTS[BreakdownReportKey.countries].alwaysOnFilters,
          order_by: [["visitors", "desc"]],
          pagination: { limit: 300, offset: 0 },
        },
      },
    ],
    { enabled: visible },
  );
  const { data, isPending, isPlaceholderData, isError } = apiState;

  const isLoading =
    isPending || isError || (isPlaceholderData && !isRealtimeSilentUpdate);

  useEffect(() => {
    if (data) {
      onDataReady(data);
    }
  }, [onDataReady, data]);

  const { maxValue, dataByAlpha3Code } = useMemo(() => {
    const dataByAlpha3Code: Map<string, CountryData> = new Map();
    let maxValue = 0;
    for (const row of data?.results ?? []) {
      const [countryName, countryCode] = row.dimensions;
      const [visitors] = row.metrics as [number];
      const entry = COUNTRIES_BY_TWO_LETTER_CODE[countryCode];
      if (!entry || !entry.alpha_3) continue;
      if (visitors > maxValue) {
        maxValue = visitors;
      }
      dataByAlpha3Code.set(entry.alpha_3, {
        alpha_3: entry.alpha_3,
        visitors,
        name: countryName,
        code: countryCode,
      });
    }
    return { maxValue, dataByAlpha3Code };
  }, [data]);

  const onCountryClick = useCallback(
    (country: CountryData) => {
      const filters = replaceFilterByPrefix(dashboardState, "country", [
        "is",
        "country",
        [country.code],
      ]);
      const labels = cleanLabels(filters, dashboardState.labels, "country", {
        [country.code]: country.name,
      });
      onCountrySelect();
      navigate({
        search: (searchRecord) => ({ ...searchRecord, filters, labels }),
      });
    },
    [navigate, dashboardState, onCountrySelect],
  );

  return (
    <LazyLoader onVisible={() => setVisible(true)}>
      <div
        className="flex flex-col justify-center items-center relative"
        style={{ minHeight: MIN_HEIGHT }}
      >
        {isLoading ? (
          <div className="mx-auto loading">
            <div />
          </div>
        ) : (
          <WorldMapSvg
            maxValue={maxValue}
            dataByAlpha3Code={dataByAlpha3Code}
            metricLabel={metricLabel}
            onCountryClick={onCountryClick}
          />
        )}
        {site.isDbip && <GeolocationNotice />}
      </div>
    </LazyLoader>
  );
};

export default WorldMap;
