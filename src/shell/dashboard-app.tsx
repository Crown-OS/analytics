import { type ReactNode, useEffect, useMemo } from "react";
import { RouterProvider } from "react-router-dom";
import ErrorBoundary from "@/dashboard/error/error-boundary";
import {
  GoBackToDashboard,
  ReloadPage,
  SomethingWentWrongMessage,
} from "@/dashboard/error/something-went-wrong";
import { SegmentsContextProvider } from "@/dashboard/filtering/segments-context";
import { createAppRouter, getRouterBasepath } from "@/dashboard/router";
import SiteContextProvider from "@/dashboard/site-context";
import ThemeContextProvider from "@/dashboard/theme-context";
import UserContextProvider from "@/dashboard/user-context";
import * as timer from "@/dashboard/util/realtime-update-timer";
import { prepareDashboardLocation } from "./dashboard-path";
import { Footer } from "./footer";
import { Header } from "./header";
import type { Session } from "./session";
import { useSession } from "./use-session";

function PageFrame({
  email,
  homePath,
  children,
}: {
  email?: string;
  homePath: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col min-h-full">
      {email && <Header email={email} homePath={homePath} />}
      <main className="flex-1 flex flex-col">
        <div
          className="container print:max-w-full"
          style={{ overflowAnchor: "none" }}
        >
          {children}
        </div>
      </main>
      <Footer />
    </div>
  );
}

function PageLoader() {
  return (
    <div className="flex min-h-full items-center justify-center">
      <div className="loading">
        <div />
      </div>
    </div>
  );
}

function Dashboard({ session }: { session: Session }) {
  const { site, me, user, segments } = session;
  const homePath = getRouterBasepath(site);
  const router = useMemo(() => {
    prepareDashboardLocation(site);
    return createAppRouter(site);
  }, [site]);

  return (
    <ErrorBoundary
      renderFallbackComponent={({ error }) => (
        <SomethingWentWrongMessage
          error={error}
          callToAction={<GoBackToDashboard site={site} />}
        />
      )}
    >
      <ThemeContextProvider>
        <SiteContextProvider site={site}>
          <UserContextProvider user={user}>
            <SegmentsContextProvider
              limitedToSegment={null}
              preloadedSegments={segments}
            >
              <PageFrame email={me.email} homePath={homePath}>
                <RouterProvider router={router} />
              </PageFrame>
            </SegmentsContextProvider>
          </UserContextProvider>
        </SiteContextProvider>
      </ThemeContextProvider>
    </ErrorBoundary>
  );
}

export default function DashboardApp() {
  const state = useSession();

  useEffect(() => timer.start(), []);

  if (state.status === "loading") {
    return <PageLoader />;
  }
  if (state.status === "error") {
    return (
      <PageFrame homePath="/">
        <SomethingWentWrongMessage
          error={state.error}
          callToAction={<ReloadPage />}
        />
      </PageFrame>
    );
  }
  return <Dashboard session={state.session} />;
}
