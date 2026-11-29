import { UIMode, useTheme } from "../theme-context";

const siteIconClassName = "shrink-0 size-5.5 rounded-md";

const placeholderSrc = (mode: UIMode) =>
  mode === UIMode.dark
    ? "/images/site-favicon-placeholder-dark.svg"
    : "/images/site-favicon-placeholder.svg";

/**
 * A site is drawn as its favicon, proxied by the backend's favicon endpoint,
 * which must be told the UI mode because an image cannot see the `dark` class.
 */
export const Favicon = ({ domain }: { domain: string }) => {
  const { mode } = useTheme();

  return (
    <img
      aria-hidden="true"
      alt=""
      src={`/favicon/sources/${encodeURIComponent(domain)}?placeholder=site&ui-mode=${mode}`}
      onError={(e) => {
        const target = e.target as HTMLImageElement;
        target.onerror = null;
        target.src = placeholderSrc(mode);
      }}
      referrerPolicy="no-referrer"
      className={siteIconClassName}
    />
  );
};
