"use client";

import { ExclamationTriangleIcon } from "@heroicons/react/20/solid";
import { useEffect, useState } from "react";
import { buttonClassName } from "@/dashboard/components/button";
import { GoogleLogo } from "./google-logo";
import { loginErrorMessage } from "./login-errors";

const GOOGLE_LOGIN_PATH = "/auth/login";
const DEFAULT_RETURN_TO = "/";

function safeReturnTo(value: string | null): string {
  return value?.startsWith("/") && !value.startsWith("//")
    ? value
    : DEFAULT_RETURN_TO;
}

function googleLoginHref(returnTo: string): string {
  return `${GOOGLE_LOGIN_PATH}?${new URLSearchParams({ return_to: returnTo })}`;
}

function useLoginParams() {
  const [params, setParams] = useState({
    returnTo: DEFAULT_RETURN_TO,
    error: null as string | null,
  });
  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    setParams({
      returnTo: safeReturnTo(search.get("return_to")),
      error: loginErrorMessage(search.get("error")),
    });
  }, []);
  return params;
}

export function LoginForm() {
  const { returnTo, error } = useLoginParams();

  return (
    <div className="flex flex-col gap-y-6">
      {error && (
        <div
          role="alert"
          className="flex gap-x-3 rounded-md p-4 bg-red-100 dark:bg-red-900/30"
        >
          <ExclamationTriangleIcon className="size-4.5 shrink-0 mt-px text-red-600 dark:text-red-500" />
          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
            {error}
          </p>
        </div>
      )}
      <a
        href={googleLoginHref(returnTo)}
        className={buttonClassName({ theme: "secondary", className: "w-full" })}
      >
        <GoogleLogo /> Continue with Google
      </a>
    </div>
  );
}
