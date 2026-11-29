import type { ReactNode } from "react";
import { useInRouterContext } from "react-router-dom";
import { AppNavigationLink } from "../navigation/use-app-navigate";
import { getRouterBasepath, rootRoute } from "../router";
import type { PlausibleSite } from "../site-context";
import RocketIcon from "../stats/modals/rocket-icon";

export function SomethingWentWrongMessage({
  error,
  callToAction = null,
}: {
  error: unknown;
  callToAction?: ReactNode;
}) {
  return (
    <div className="text-center text-gray-900 dark:text-gray-100 mt-36">
      <RocketIcon />
      <div className="text-lg">
        <span className="font-bold">Oops! Something went wrong.</span>
        {!!callToAction && " "}
        {callToAction}
      </div>
      <div className="text-md font-mono mt-2">
        {error instanceof Error
          ? [error.name, error.message].join(": ")
          : "Unknown error"}
      </div>
    </div>
  );
}

const linkClass =
  "hover:underline text-indigo-600 hover:text-indigo-700 dark:text-indigo-500 dark:hover:text-indigo-600";

export function GoBackToDashboard({
  site,
}: {
  site: Pick<PlausibleSite, "domain" | "shared">;
}) {
  const canUseAppLink = useInRouterContext();
  const linkText = "go to dashboard";

  return (
    <span>
      Try going back or
      {canUseAppLink ? (
        <AppNavigationLink path={rootRoute.path} className={linkClass}>
          {linkText}
        </AppNavigationLink>
      ) : (
        <a href={getRouterBasepath(site)} className={linkClass}>
          {linkText}
        </a>
      )}
    </span>
  );
}

export function ReloadPage() {
  return (
    <>
      Try
      <a href={window.location.href} className={linkClass}>
        {"reloading the page"}
      </a>
    </>
  );
}
