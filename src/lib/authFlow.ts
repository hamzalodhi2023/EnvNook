/**
 * Pure rules for the custom Clerk auth flows.
 * Kept out of the pages so they can be tested without a browser.
 */

export type AuthErrorKind =
  | 'already_signed_in'
  | 'unknown_account'
  | 'existing_account'
  | 'other';

/**
 * Clerk Frontend API codes that mean "this client already has a session".
 * `session_exists` comes from POST /v1/client/sign_ins in single-session mode.
 * `identifier_already_signed_in` comes from OAuth sign-in for an active user.
 */
const ALREADY_SIGNED_IN_CODES = [
  'session_exists',
  'identifier_already_signed_in',
  'already_signed_in',
] as const;

const UNKNOWN_ACCOUNT_CODES = [
  'form_identifier_not_found',
  'identifier_not_found',
  'external_account_not_found',
] as const;

const EXISTING_ACCOUNT_CODES = [
  'form_identifier_exists',
  'identifier_already_exists',
  'external_account_exists',
] as const;

export function isAlreadySignedInError(code: string | null | undefined): boolean {
  return code != null && (ALREADY_SIGNED_IN_CODES as readonly string[]).includes(code);
}

export function classifyAuthError(code: string | null | undefined): AuthErrorKind {
  if (isAlreadySignedInError(code)) return 'already_signed_in';
  if (code != null && (UNKNOWN_ACCOUNT_CODES as readonly string[]).includes(code)) {
    return 'unknown_account';
  }
  if (code != null && (EXISTING_ACCOUNT_CODES as readonly string[]).includes(code)) {
    return 'existing_account';
  }
  return 'other';
}

/**
 * A signed-in client must not start another sign-in attempt.
 * `hasSession` is the Clerk client state, which can be ahead of `isSignedIn`.
 */
export function shouldStartAuthRequest(input: {
  isLoaded: boolean;
  isSignedIn: boolean;
  hasSession: boolean;
  busy: boolean;
}): boolean {
  return input.isLoaded && !input.isSignedIn && !input.hasSession && !input.busy;
}

export interface ExistingSessionSource {
  existingSession?: { sessionId: string } | null;
}

/**
 * Finds the session id Clerk already created. The attempt result is the most
 * precise source; the client session list is the fallback.
 */
export function pickExistingSessionId(
  sources: Array<ExistingSessionSource | null | undefined>,
  fallbackIds: Array<string | null | undefined> = [],
): string | null {
  for (const source of sources) {
    const id = source?.existingSession?.sessionId;
    if (id) return id;
  }
  for (const id of fallbackIds) {
    if (id) return id;
  }
  return null;
}

export interface SingleFlight {
  begin(): boolean;
  end(): void;
  readonly active: boolean;
}

/**
 * Stops two clicks or two submits before React re-renders the disabled button.
 * A guard is a plain object, so the rule is testable without a browser.
 */
export function createSingleFlight(): SingleFlight {
  let active = false;
  return {
    begin() {
      if (active) return false;
      active = true;
      return true;
    },
    end() {
      active = false;
    },
    get active() {
      return active;
    },
  };
}
