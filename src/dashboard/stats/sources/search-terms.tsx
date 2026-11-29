import React, { useEffect, useMemo } from "react";
import LazyLoader from "../../components/lazy-loader";
import { numberShortFormatter } from "../../util/number-formatter";
import { type ColumnConfiguration, MetricValueWrapper } from "../breakdowns";
import RocketIcon from "../modals/rocket-icon";
import {
  Bar,
  DEFAULT_METRIC_COLUMN_WIDTH,
  IndexBreakdownRenderer,
} from "../reports/index-breakdown";
import {
  type SearchTermsErrorCode,
  type SearchTermsErrorPayload,
  type SearchTermsResultItem,
  type SearchTermsSuccessResponse,
  useIndexGoogleSearchTermsQuery,
} from "./fetch-search-terms";

function ErrorMessage({
  code,
}: {
  code: SearchTermsErrorCode;
}): React.JSX.Element {
  if (code === "not_configured") {
    return <div>The site is not connected to Google Search Keywords</div>;
  } else if (code === "unsupported_filters") {
    return (
      <div>
        Unable to fetch keyword data from Search Console because it does not
        support the current set of filters
      </div>
    );
  } else if (code === "period_too_recent") {
    return (
      <div>
        No search terms were found for this period. Please adjust or extend your
        time range. Check{" "}
        <a
          href="https://plausible.io/docs/google-search-console-integration#i-dont-see-google-search-query-data-in-my-dashboard"
          target="_blank"
          rel="noreferrer"
          className="hover:underline text-indigo-700 dark:text-indigo-500"
        >
          our documentation
        </a>{" "}
        for more details.
      </div>
    );
  } else {
    return <div>Unable to fetch keyword data from Search Console</div>;
  }
}

export function SearchTerms({
  onDataReady,
}: {
  onDataReady: (data: SearchTermsSuccessResponse) => void;
}) {
  const [visible, setVisible] = React.useState(false);

  const apiState = useIndexGoogleSearchTermsQuery({ enabled: visible });

  useEffect(() => {
    if (apiState.data) {
      onDataReady(apiState.data);
    }
  }, [apiState.data, onDataReady]);

  const barMaxValue = useMemo(() => {
    if (!apiState.data) return null;
    return Math.max(...apiState.data.results.map((item) => item.visitors));
  }, [apiState.data]);

  const columns = useMemo(():
    | ColumnConfiguration<SearchTermsResultItem>[]
    | null => {
    if (barMaxValue === null) {
      return null;
    }

    return [
      {
        key: "dimension",
        renderLabel: () => "Search term",
        renderCell: (item, _isActive) => (
          <Bar
            barWidthPercent={(item.visitors / barMaxValue) * 100}
            className="bg-blue-50 group-hover/row:bg-blue-100"
          >
            {item.name}
          </Bar>
        ),
        align: "left",
      },
      {
        key: "visitors",
        renderLabel: () => "Visitors",
        renderCell: (item, _isActive) => (
          <MetricValueWrapper>
            {numberShortFormatter(item.visitors)}
          </MetricValueWrapper>
        ),
        width: DEFAULT_METRIC_COLUMN_WIDTH,
        align: "right",
      },
    ];
  }, [barMaxValue]);

  if (apiState.error) {
    const { error_code } = apiState.error.payload as SearchTermsErrorPayload;

    return (
      <div className="text-center text-gray-700 dark:text-gray-300 text-sm mt-20">
        <RocketIcon />
        <ErrorMessage code={error_code} />
      </div>
    );
  }
  return (
    <LazyLoader onVisible={() => setVisible(true)}>
      <IndexBreakdownRenderer<SearchTermsResultItem>
        {...apiState}
        rows={apiState.data?.results ?? []}
        getDimensionValue={(row) => row.name}
        isRealtimeSilentUpdate={false}
        columns={columns}
      />
    </LazyLoader>
  );
}
