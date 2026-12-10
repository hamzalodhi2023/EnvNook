/**
 * Small, pure rules for after-auth navigation.
 * Kept out of the page so they can be tested without a browser.
 */

/**
 * True when the auth form must be replaced by the app.
 * A signed-in user must never stay on the sign-in page.
 */
export function shouldRedirectToApp(isLoaded: boolean, isSignedIn: boolean | undefined): boolean {
  return isLoaded && isSignedIn === true;
}

/**
 * Clerk decorates the destination for the current environment (cookie refresh,
 * satellite domains). A decorated URL can be absolute; a relative one is
 * handled by the router.
 */
export function resolveAuthDestination(
  decorateUrl: (url: string) => string,
  destination = '/app',
): { url: string; external: boolean } {
  const url = decorateUrl(destination);
  return { url, external: /^https?:\/\//i.test(url) };
}

/**
 * Clerk returns `session_exists` / `already_signed_in` when a session is
 * already active. That is success for this screen, not an error.
 */
export function isAlreadySignedInError(code: string | null | undefined): boolean {
  return code === 'session_exists' || code === 'already_signed_in';
}
