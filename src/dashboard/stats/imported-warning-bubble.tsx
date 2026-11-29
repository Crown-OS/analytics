import { ExclamationCircleIcon } from "@heroicons/react/24/outline";
import type { QueryApiResponse } from "../api";
import { Tooltip } from "../util/tooltip";
import { useBodyPortalRef } from "./breakdowns";

export default function ImportedWarningBubble({
  queryApiResponse,
  message,
}: {
  queryApiResponse: QueryApiResponse | null;
  message?: string;
}) {
  const importsSkipReason = queryApiResponse?.meta?.imports_skip_reason;
  const isRealtime = queryApiResponse?.extraContext.isRealtime;

  const tooltipMessage =
    importsSkipReason === "unsupported_query" && !isRealtime
      ? (message ?? "Imported data is excluded due to applied filters")
      : null;

  return tooltipMessage ? <WarningBubble message={tooltipMessage} /> : null;
}

function WarningBubble({ message }: { message: string }) {
  const portalRef = useBodyPortalRef();
  return (
    <Tooltip info={message} containerRef={portalRef}>
      <ExclamationCircleIcon className="mb-1 size-4.5 text-gray-500 dark:text-gray-400" />
    </Tooltip>
  );
}
