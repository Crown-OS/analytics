import type { Metadata } from "next";
import { LoginForm } from "@/auth/login-form";
import { Logo } from "@/shell/logo";

export const metadata: Metadata = {
  title: "Sign in · CrownOS Analytics",
};

export default function LoginPage() {
  return (
    <div className="min-h-screen w-full bg-white dark:bg-gray-900">
      <div className="flex justify-center pt-12 sm:pt-20">
        <Logo />
      </div>
      <div className="max-w-md mx-auto mt-10 sm:mt-16 px-4 flex flex-col gap-y-2 text-center text-gray-900 dark:text-gray-300">
        <h1 className="text-lg sm:text-xl font-semibold">
          Sign in to your account
        </h1>
        <p className="text-base text-gray-500 dark:text-gray-400 text-pretty">
          Use the Google account that has access to this dashboard.
        </p>
      </div>
      <div className="w-full max-w-md mx-auto mt-10 pb-16 px-4">
        <LoginForm />
      </div>
    </div>
  );
}
