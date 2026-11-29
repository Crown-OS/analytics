import type React from "react";
import { buttonClassName } from "./button";

export function FeatureSetupNotice({
  title,
  info,
  callToAction,
}: {
  title: React.ReactNode;
  info: React.ReactNode;
  callToAction: { link: string; action: string };
}) {
  return (
    <div className="relative size-full flex items-center justify-center">
      <div className="relative py-3 max-w-2xl">
        <div className="text-center mt-2 text-gray-800 dark:text-gray-200 font-medium text-pretty">
          {title}
        </div>
        <div className="text-center mt-4 font-small text-sm text-gray-500 dark:text-gray-300 text-pretty">
          {info}
        </div>
        <div className="text-xs sm:text-sm flex mt-6 mb-1 justify-center">
          <a
            href={callToAction.link}
            target="_blank"
            rel="noreferrer"
            className={buttonClassName({ theme: "primary" })}
          >
            {callToAction.action} &rarr;
          </a>
        </div>
      </div>
    </div>
  );
}
