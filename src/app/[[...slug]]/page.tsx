import { DashboardClient } from "./client";

export function generateStaticParams() {
  return [{ slug: [""] }];
}

export default function Page() {
  return (
    <>
      <DashboardClient />
      <div id="modal_root" />
    </>
  );
}
