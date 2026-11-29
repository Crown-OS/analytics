import { useSiteContext } from "../../site-context";
import { parseUTCDate } from "../../util/date";

export function ImportedDataNote() {
  const site = useSiteContext();
  const nativeStart = parseUTCDate(site.nativeStatsBegin).format("MMM D, YYYY");

  return (
    <p className="px-4 pb-3 text-xs text-gray-500 dark:text-gray-400">
      {`Includes data imported from Cloudflare Web Analytics before ${nativeStart}; bounce rate and duration are not available for those days.`}
    </p>
  );
}
