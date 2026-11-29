const LOGIN_ERRORS: Record<string, string> = {
  not_allowed: "This Google account doesn't have access",
  google: "Google sign-in failed, try again",
  expired: "Sign-in expired, try again",
};

export function loginErrorMessage(code: string | null): string | null {
  return code ? (LOGIN_ERRORS[code] ?? null) : null;
}
