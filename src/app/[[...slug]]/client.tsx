"use client";

import dynamic from "next/dynamic";

const DashboardApp = dynamic(() => import("@/shell/dashboard-app"), {
  ssr: false,
});

export function DashboardClient() {
  return <DashboardApp />;
}
