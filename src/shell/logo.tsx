import classNames from "classnames";

const CROWN_PATH =
  "M16 18L125.98 115.041L152 18L178.02 115.041L288 18C288 18 282.702 36.957 271.848 61.6117L209.114 231L190.96 163.296C179.106 169.399 166.126 173 152 173C137.874 173 124.894 169.399 113.04 163.296L94.8863 231L32.152 61.6117C21.2977 36.957 16 18 16 18Z";

export function LogoMark({
  className,
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      aria-hidden="true"
      className={classNames("shrink-0", className)}
    >
      <rect
        width="512"
        height="512"
        rx="112"
        className={inverted ? "fill-white" : "fill-gray-950 dark:fill-white"}
      />
      <path
        transform="translate(88.35 118.68) scale(1.1029)"
        d={CROWN_PATH}
        className={inverted ? "fill-gray-950" : "fill-white dark:fill-gray-950"}
      />
    </svg>
  );
}

export function Logo({
  className,
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  return (
    <span
      className={classNames("inline-flex items-center gap-x-2.5", className)}
    >
      <LogoMark className="size-8" inverted={inverted} />
      <span
        className={classNames(
          "text-lg font-bold tracking-tight",
          inverted ? "text-white" : "text-gray-900 dark:text-gray-100",
        )}
      >
        CrownOS{" "}
        <span
          className={classNames(
            "font-medium",
            inverted ? "text-gray-400" : "text-gray-500 dark:text-gray-400",
          )}
        >
          Analytics
        </span>
      </span>
    </span>
  );
}
