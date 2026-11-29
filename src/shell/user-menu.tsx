import {
  Popover,
  PopoverButton,
  PopoverPanel,
  Transition,
} from "@headlessui/react";
import { ChevronDownIcon } from "@heroicons/react/20/solid";
import classNames from "classnames";
import { LOGOUT_PATH } from "@/auth/login-redirect";
import { buttonClassName } from "@/dashboard/components/button";
import { popover } from "@/dashboard/components/popover";
import { MenuSeparator } from "@/dashboard/nav-menu/nav-menu-components";
import { SOURCE_CODE_URL } from "./links";

const itemClassName = classNames(
  popover.items.classNames.navigationLink,
  popover.items.classNames.hoverLink,
);

function Avatar({ email }: { email: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-6 items-center justify-center rounded-full bg-gray-900 text-xs font-semibold uppercase text-white dark:bg-gray-100 dark:text-gray-900"
    >
      {email.charAt(0)}
    </span>
  );
}

export function UserMenu({ email }: { email: string }) {
  return (
    <Popover className="relative">
      <PopoverButton
        className={buttonClassName({
          theme: "ghost",
          size: "sm",
          className: "pr-1.5",
        })}
      >
        <span className="hidden md:block text-sm font-medium truncate dark:text-gray-100">
          {email}
        </span>
        <Avatar email={email} />
        <ChevronDownIcon className="size-4 text-gray-500 dark:text-gray-400" />
      </PopoverButton>
      <Transition
        as="div"
        {...popover.transition.props}
        className={classNames(popover.transition.classNames.right, "mt-2")}
      >
        <PopoverPanel
          className={classNames(
            popover.panel.classNames.roundedSheet,
            "w-64 max-w-xs",
          )}
        >
          <div className={popover.items.classNames.staticRow}>
            <div className="text-xs text-gray-500 dark:text-gray-400">
              Signed in as
            </div>
            <p className="truncate font-medium text-gray-900 dark:text-gray-100">
              {email}
            </p>
          </div>
          <MenuSeparator />
          <a
            className={itemClassName}
            href={SOURCE_CODE_URL}
            target="_blank"
            rel="noreferrer"
          >
            Source code
          </a>
          <a className={itemClassName} href={LOGOUT_PATH}>
            Sign out
          </a>
        </PopoverPanel>
      </Transition>
    </Popover>
  );
}
