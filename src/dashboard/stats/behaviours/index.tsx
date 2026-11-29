import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useCallback,
  useEffect,
  useState,
} from "react";
import type { QueryApiResponse } from "../../api";
import * as api from "../../api";
import { FeatureSetupNotice } from "../../components/feature-setup-notice";
import { Pill } from "../../components/pill";
import {
  DropdownTabButton,
  TabButton,
  TabWrapper,
} from "../../components/tabs";
import type { DashboardState, Filter } from "../../dashboard-state";
import { useDashboardStateContext } from "../../dashboard-state-context";
import { conversionsRoute, customPropsRoute } from "../../router";
import { type PlausibleSite, useSiteContext } from "../../site-context";
import { useUserContext } from "../../user-context";
import {
  FILTER_OPERATIONS,
  getGoalFilter,
  hasConversionGoalFilter,
} from "../../util/filters";
import { getSpecialGoal, isSpecialGoal } from "../../util/goals";
import * as storage from "../../util/storage";
import * as url from "../../util/url";
import ImportedWarningBubble from "../imported-warning-bubble";
import type { Metric } from "../metrics";
import MoreLink from "../more-link";
import { MoreLinkState } from "../more-link-state";
import { DEFAULT_METRIC_COLUMN_WIDTH } from "../reports/index-breakdown";
import { ReportHeader } from "../reports/report-header";
import { ReportLayout } from "../reports/report-layout";
import Conversions from "./conversions";
import {
  getFirstPreferenceFromEnabledModes,
  Mode,
  ModesContextProvider,
  useModesContext,
} from "./modes-context";
import Properties from "./props";
import { SpecialGoalPropBreakdown } from "./special-goal-prop-breakdown";

export const BEHAVIOURS_BAR_COLOR = "bg-red-50 group-hover/row:bg-red-100";
export const BEHAVIOURS_METRIC_COLUMN_WIDTH = `${DEFAULT_METRIC_COLUMN_WIDTH} md:w-22 md:min-w-22`;
export const BEHAVIOURS_METRICS_HIDDEN_ON_MOBILE: Metric[] = [
  "events",
  "total_revenue",
  "average_revenue",
];

function singleGoalFilterApplied(dashboardState: DashboardState): boolean {
  const goalFilter = getGoalFilter(dashboardState);
  if (goalFilter) {
    const [operation, _filterKey, clauses] = goalFilter as Filter;
    return operation === FILTER_OPERATIONS.is && clauses.length === 1;
  } else {
    return false;
  }
}

const STORAGE_KEYS = {
  getForTab: ({ site }: { site: PlausibleSite }): string =>
    storage.getDomainScopedStorageKey("behavioursTab", site.domain),
  getForPropKey: ({ site }: { site: PlausibleSite }): string =>
    storage.getDomainScopedStorageKey("prop_key", site.domain),
  getForPropKeyForGoal: ({
    goalName,
    site,
  }: {
    goalName: string;
    site: PlausibleSite;
  }): string =>
    storage.getDomainScopedStorageKey(`${goalName}__prop_key)`, site.domain),
};

function getPropKeyFromStorage({
  site,
  dashboardState,
}: {
  site: PlausibleSite;
  dashboardState: DashboardState;
}): string | null {
  if (singleGoalFilterApplied(dashboardState)) {
    const goalFilter = getGoalFilter(dashboardState) as Filter;
    const [_operation, _dimension, [goalName]] = goalFilter;
    const storedForGoal = storage.getItem(
      STORAGE_KEYS.getForPropKeyForGoal({
        goalName: String(goalName),
        site,
      }),
    );
    if (storedForGoal) {
      return storedForGoal;
    }
  }

  return storage.getItem(STORAGE_KEYS.getForPropKey({ site }));
}

function storePropKey({
  site,
  propKey,
  dashboardState,
}: {
  site: PlausibleSite;
  propKey: string;
  dashboardState: DashboardState;
}): void {
  if (singleGoalFilterApplied(dashboardState)) {
    const goalFilter = getGoalFilter(dashboardState) as Filter;
    const [_operation, _dimension, [goalName]] = goalFilter;
    storage.setItem(
      STORAGE_KEYS.getForPropKeyForGoal({ goalName: String(goalName), site }),
      propKey,
    );
  } else {
    storage.setItem(STORAGE_KEYS.getForPropKey({ site }), propKey);
  }
}

type BehavioursProps = {
  setMode: Dispatch<SetStateAction<Mode | null>>;
  mode: Mode;
};

function Behaviours({ setMode, mode }: BehavioursProps): ReactNode {
  const { dashboardState } = useDashboardStateContext();
  const goalFilter = getGoalFilter(dashboardState);
  const specialGoal = goalFilter ? getSpecialGoal(goalFilter) : null;
  const site = useSiteContext();
  const user = useUserContext();
  const { enabledModes } = useModesContext();
  const adminAccess = ["owner", "admin", "editor", "super_admin"].includes(
    user.role,
  );

  const initialSelectedPropKey =
    getPropKeyFromStorage({ site, dashboardState }) || null;
  const [selectedPropKey, setSelectedPropKey] = useState<string | null>(
    initialSelectedPropKey,
  );
  const [propertyKeys, setPropertyKeys] = useState<string[]>(
    selectedPropKey !== null ? [selectedPropKey] : [],
  );

  const [showingPropsForGoalFilter, setShowingPropsForGoalFilter] =
    useState(false);

  const [currentQueryApiResponse, setCurrentQueryApiResponse] =
    useState<QueryApiResponse | null>(null);

  const moreLinkState = currentQueryApiResponse
    ? currentQueryApiResponse.results.length > 0
      ? MoreLinkState.READY
      : MoreLinkState.HIDDEN
    : MoreLinkState.LOADING;

  const onGoalFilterClick = useCallback(
    (goalName: string) => {
      const isSpecialGoalClick = isSpecialGoal(goalName);

      if (
        !isSpecialGoalClick &&
        enabledModes.includes(Mode.PROPS) &&
        site.hasProps
      ) {
        setShowingPropsForGoalFilter(true);
        setMode(Mode.PROPS);
      }
    },
    [enabledModes, setMode, site.hasProps],
  );

  useEffect(() => {
    const justRemovedGoalFilter = !hasConversionGoalFilter(dashboardState);
    if (
      mode === Mode.PROPS &&
      justRemovedGoalFilter &&
      showingPropsForGoalFilter
    ) {
      setShowingPropsForGoalFilter(false);
      setMode(Mode.CONVERSIONS);
    }
  }, [hasConversionGoalFilter(dashboardState)]);

  function setPropKeyFactory(selectedPropKeyName: string): () => void {
    return () => {
      storage.setItem(STORAGE_KEYS.getForTab({ site }), Mode.PROPS);
      storePropKey({ site, propKey: selectedPropKeyName, dashboardState });
      setMode(Mode.PROPS);
      setSelectedPropKey(selectedPropKeyName);
    };
  }

  useEffect(() => {
    // Fetch property keys when PROPS mode is enabled (not just when active)
    // This ensures the dropdown appears immediately on page refresh
    if (
      enabledModes.includes(Mode.PROPS) &&
      site.hasProps &&
      site.propsAvailable
    ) {
      api
        .get(url.apiPath(site, "/suggestions/prop_key"), dashboardState, {
          q: "",
        })
        .then((propKeys: Array<{ value: string }>) => {
          const propKeyValues = propKeys.map((entry) => entry.value);
          setPropertyKeys(propKeyValues);
          if (propKeyValues.length > 0) {
            const stored = getPropKeyFromStorage({ site, dashboardState });
            const storedExists = stored && propKeyValues.includes(stored);

            if (storedExists) {
              setSelectedPropKey(stored);
            } else {
              const firstAvailable = propKeyValues[0];
              setSelectedPropKey(firstAvailable);
              storePropKey({ site, propKey: firstAvailable, dashboardState });
            }
          } else {
            setSelectedPropKey(null);
          }
        })
        .catch((error: unknown) => {
          console.error("Failed to fetch property keys:", error);
          setPropertyKeys([]);
          setSelectedPropKey(null);
        });
    } else {
      // Clear property keys when PROPS is not available
      setPropertyKeys([]);
      setSelectedPropKey(null);
    }
  }, [site, dashboardState, enabledModes]);

  function setTabFactory(tab: Mode): () => void {
    return () => {
      storage.setItem(STORAGE_KEYS.getForTab({ site }), tab);
      setMode(tab);
    };
  }

  function renderConversions(): ReactNode {
    if (site.hasGoals) {
      if (specialGoal) {
        return (
          <SpecialGoalPropBreakdown
            prop={specialGoal.prop}
            onDataReady={setCurrentQueryApiResponse}
          />
        );
      } else {
        return (
          <Conversions
            onGoalFilterClick={onGoalFilterClick}
            onDataReady={setCurrentQueryApiResponse}
          />
        );
      }
    } else if (adminAccess) {
      return (
        <FeatureSetupNotice
          title={"Measure how often visitors complete specific actions"}
          info={
            "Goals allow you to track registrations, button clicks, form completions, external link clicks, file downloads, 404 error pages and more."
          }
          callToAction={{
            action: "Learn about goals",
            link: "https://plausible.io/docs/goal-conversions",
          }}
        />
      );
    } else {
      return noDataYet();
    }
  }

  function renderProps(): ReactNode {
    if (site.hasProps && site.propsAvailable) {
      return (
        <Properties
          propKey={selectedPropKey}
          onDataReady={setCurrentQueryApiResponse}
        />
      );
    } else if (adminAccess) {
      return (
        <FeatureSetupNotice
          title={"Attach your own data to the stats"}
          info={
            "Create custom metrics and analyze data specific to your business."
          }
          callToAction={{
            action: "Learn about properties",
            link: "https://plausible.io/docs/custom-props/introduction",
          }}
        />
      );
    } else {
      return noDataYet();
    }
  }

  function noDataYet(): ReactNode {
    return (
      <div className="flex-1 flex items-center justify-center font-medium text-gray-500 dark:text-gray-400">
        No data yet
      </div>
    );
  }

  function renderContent(): ReactNode {
    switch (mode) {
      case Mode.CONVERSIONS:
        return renderConversions();
      case Mode.PROPS:
        return renderProps();
    }
  }

  function getMoreLinkProps(): {
    path: string;
    params?: Record<string, string>;
    search: (search: string) => string;
  } | null {
    switch (mode) {
      case Mode.CONVERSIONS:
        return specialGoal
          ? {
              path: customPropsRoute.path,
              params: { propKey: url.maybeEncodeRouteParam(specialGoal.prop) },
              search: (search: string) => search,
            }
          : {
              path: conversionsRoute.path,
              search: (search: string) => search,
            };
      case Mode.PROPS:
        if (!selectedPropKey) {
          return null;
        }
        return {
          path: customPropsRoute.path,
          params: { propKey: url.maybeEncodeRouteParam(selectedPropKey) },
          search: (search: string) => search,
        };
      default:
        return null;
    }
  }

  function isEnabled(checkMode: Mode): boolean {
    return enabledModes.includes(checkMode);
  }

  function isRealtime(): boolean {
    return dashboardState.period === "realtime";
  }

  if (!mode) {
    return null;
  }

  const moreLinkProps = getMoreLinkProps();

  return (
    <ReportLayout testId="report-behaviours" className="col-span-full">
      <ReportHeader>
        <div className="flex gap-x-2">
          <TabWrapper>
            {isEnabled(Mode.CONVERSIONS) &&
              (specialGoal ? (
                <TabButton
                  active={mode === Mode.CONVERSIONS}
                  onClick={setTabFactory(Mode.CONVERSIONS)}
                >
                  {specialGoal.title}
                </TabButton>
              ) : (
                <TabButton
                  active={mode === Mode.CONVERSIONS}
                  onClick={setTabFactory(Mode.CONVERSIONS)}
                >
                  Goals
                </TabButton>
              ))}
            {isEnabled(Mode.PROPS) &&
            !!propertyKeys.length &&
            site.propsAvailable ? (
              <DropdownTabButton
                className="md:relative"
                transitionClassName="md:left-auto md:w-80 md:origin-top-right"
                active={mode === Mode.PROPS}
                options={propertyKeys.map((key) => ({
                  label: key,
                  onClick: setPropKeyFactory(key),
                  selected: selectedPropKey === key,
                }))}
                searchable={true}
              >
                Properties
              </DropdownTabButton>
            ) : (
              <TabButton
                active={mode === Mode.PROPS}
                onClick={setTabFactory(Mode.PROPS)}
              >
                Properties
              </TabButton>
            )}
          </TabWrapper>
          {isRealtime() && mode === Mode.CONVERSIONS && (
            <Pill className="-mt-1">last 30min</Pill>
          )}
          <ImportedWarningBubble
            queryApiResponse={currentQueryApiResponse}
            message={
              mode === Mode.PROPS
                ? "Imported data is unavailable in this view"
                : undefined
            }
          />
        </div>
        {moreLinkProps !== null && (
          <MoreLink state={moreLinkState} linkProps={moreLinkProps} />
        )}
      </ReportHeader>
      {renderContent()}
    </ReportLayout>
  );
}

function BehavioursOuter(): ReactNode {
  const site = useSiteContext();
  const { enabledModes } = useModesContext();
  const [mode, setMode] = useState<Mode | null>(null);

  useEffect(() => {
    const storedMode = storage.getItem(STORAGE_KEYS.getForTab({ site }));
    // updates current mode when available modes change (if needed), loads user's stored mode
    setMode((currentMode) =>
      getFirstPreferenceFromEnabledModes(
        [currentMode, storedMode] as Mode[],
        enabledModes,
      ),
    );
  }, [enabledModes, site]);

  return enabledModes.length && mode ? (
    <Behaviours mode={mode} setMode={setMode} />
  ) : null;
}

export default function BehavioursWrapped(): ReactNode {
  return (
    <ModesContextProvider>
      <BehavioursOuter />
    </ModesContextProvider>
  );
}
