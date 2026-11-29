import { getRouterBasepath } from "@/dashboard/router";
import type { PlausibleSite } from "@/dashboard/site-context";
import { maybeDoFERedirect } from "@/dashboard/util/url-search-params";

export function prepareDashboardLocation(site: PlausibleSite): void {
  const basepath = getRouterBasepath(site);
  const { pathname, search, hash } = window.location;
  if (pathname === "/" || pathname === "") {
    window.history.replaceState({}, "", `${basepath}${search}${hash}`);
  }
  try {
    maybeDoFERedirect(window.location, window.history, null);
  } catch (error) {
    console.error("Error redirecting in a backwards compatible way", error);
  }
}
