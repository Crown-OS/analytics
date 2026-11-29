import classNames from "classnames";
import type React from "react";

export function ReportLayout({
  children,
  testId,
  className,
  autoHeight = false,
}: {
  children: React.ReactNode;
  testId?: string;
  className?: string;
  autoHeight?: boolean;
}) {
  return (
    <div
      data-testid={testId}
      className={classNames(
        "relative min-h-[430px] w-full p-5 flex flex-col bg-white dark:bg-gray-900 shadow-sm rounded-md",
        !autoHeight && "md:min-h-initial md:h-27.25rem",
        className,
      )}
    >
      {children}
      <div data-testid="report-end"></div>
    </div>
  );
}
