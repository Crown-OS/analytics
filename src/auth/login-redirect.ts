export const LOGIN_PATH = "/login";
export const LOGOUT_PATH = "/auth/logout";

export function loginUrl(returnTo: string): string {
  return `${LOGIN_PATH}?${new URLSearchParams({ return_to: returnTo })}`;
}

export function currentPath(): string {
  const { pathname, search, hash } = window.location;
  return `${pathname}${search}${hash}`;
}

export function redirectToLogin(): void {
  window.location.assign(loginUrl(currentPath()));
}

export function isUnauthorized(response: Response): boolean {
  return response.status === 401;
}
