import {
  CROWNOS_URL,
  LICENSE_URL,
  SOURCE_CODE_URL,
  UPSTREAM_URL,
} from "./links";
import { Logo } from "./logo";

const linkClassName = "text-base leading-6 text-gray-300 hover:text-white";

const FOOTER_LINKS = [
  { label: "CrownOS", href: CROWNOS_URL },
  { label: "Source code", href: SOURCE_CODE_URL },
  { label: "License (AGPL-3.0)", href: LICENSE_URL },
  { label: "Plausible Analytics CE", href: UPSTREAM_URL },
];

export function Footer() {
  return (
    <footer className="mt-24 bg-gray-800 dark:bg-gray-900 print:hidden">
      <div className="container px-4 py-12 sm:px-6 lg:py-16 lg:px-8">
        <div className="xl:grid xl:grid-cols-3 xl:gap-8">
          <div className="my-8 xl:my-0">
            <Logo inverted />
            <p className="mt-4 text-base text-gray-400 leading-6">
              Privacy-friendly analytics for crownos.org. The dashboard is
              derived from Plausible Analytics Community Edition and is free
              software under the GNU AGPL.
            </p>
          </div>
          <div className="xl:col-span-2 xl:flex xl:justify-end">
            <div>
              <h4 className="text-sm font-semibold tracking-wider text-gray-400 uppercase leading-5">
                Project
              </h4>
              <ul className="mt-4 flex flex-col gap-y-4">
                {FOOTER_LINKS.map(({ label, href }) => (
                  <li key={href}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className={linkClassName}
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
