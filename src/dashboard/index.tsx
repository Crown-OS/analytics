import { useMemo } from "react";
import { CurrentVisitorsProvider } from "./current-visitors-context";
import { useDashboardStateContext } from "./dashboard-state-context";
import { TopBar } from "./nav-menu/top-bar";
import Behaviours from "./stats/behaviours";
import { Devices } from "./stats/devices";
import { Downloads } from "./stats/downloads";
import { GraphIntervalProvider } from "./stats/graph/graph-interval-context";
import { ImportsIncludedProvider } from "./stats/graph/imports-included-context";
import VisitorGraph from "./stats/graph/visitor-graph";
import { Locations } from "./stats/locations";
import Pages from "./stats/pages";
import Sources from "./stats/sources";
import { isRealTimeDashboard } from "./util/filters";

function DashboardStats() {
  return (
    <>
      <div className="col-span-full">
        <VisitorGraph />
      </div>
      <Sources />
      <Pages />
      <Locations />
      <Devices />
      <Behaviours />
      <Downloads />
    </>
  );
}

function useIsRealtimeDashboard() {
  const {
    dashboardState: { period },
  } = useDashboardStateContext();
  return useMemo(() => isRealTimeDashboard({ period }), [period]);
}

function Dashboard() {
  const isRealTimeDashboard = useIsRealtimeDashboard();

  return (
    <CurrentVisitorsProvider>
      <GraphIntervalProvider>
        <ImportsIncludedProvider>
          <div className="mb-16 grid grid-cols-1 md:grid-cols-2 gap-5">
            <TopBar showCurrentVisitors={!isRealTimeDashboard} />
            <DashboardStats />
          </div>
        </ImportsIncludedProvider>
      </GraphIntervalProvider>
    </CurrentVisitorsProvider>
  );
}

export default Dashboard;
