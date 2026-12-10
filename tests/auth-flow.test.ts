import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  classifyAuthError,
  createSingleFlight,
  isAlreadySignedInError,
  pickExistingSessionId,
  shouldStartAuthRequest,
} from '../src/lib/authFlow';
import { shouldRedirectToApp } from '../src/lib/authRedirect';

const authPages = readFileSync('src/pages/AuthPages.tsx', 'utf8');

describe("Clerk 'already signed in' responses", () => {
  it('treats the single-session mode code as an existing session', () => {
    // POST /v1/client/sign_ins returns this in single-session mode.
    expect(isAlreadySignedInError('session_exists')).toBe(true);
    expect(classifyAuthError('session_exists')).toBe('already_signed_in');
  });

  it('treats the OAuth already-signed-in code as an existing session', () => {
    expect(isAlreadySignedInError('identifier_already_signed_in')).toBe(true);
    expect(classifyAuthError('identifier_already_signed_in')).toBe('already_signed_in');
  });

  it('does not treat a failed authentication as success', () => {
    for (const code of [
      'form_password_incorrect',
      'form_identifier_not_found',
      'verification_failed',
      null,
      undefined,
    ]) {
      expect(isAlreadySignedInError(code)).toBe(false);
    }
    expect(classifyAuthError('form_password_incorrect')).toBe('other');
    expect(classifyAuthError('form_identifier_not_found')).toBe('unknown_account');
    expect(classifyAuthError('external_account_exists')).toBe('existing_account');
  });
});

describe('never start a request with an active session', () => {
  const ready = { isLoaded: true, isSignedIn: false, hasSession: false, busy: false };

  it('starts for a signed-out client with no session', () => {
    expect(shouldStartAuthRequest(ready)).toBe(true);
  });

  it('does not start before Clerk has loaded', () => {
    expect(shouldStartAuthRequest({ ...ready, isLoaded: false })).toBe(false);
  });

  it('does not start when Clerk reports a signed-in user', () => {
    expect(shouldStartAuthRequest({ ...ready, isSignedIn: true })).toBe(false);
  });

  it('does not start when the client holds a session but the hook lags', () => {
    expect(shouldStartAuthRequest({ ...ready, hasSession: true })).toBe(false);
  });

  it('does not start a second request while one is in flight', () => {
    expect(shouldStartAuthRequest({ ...ready, busy: true })).toBe(false);
  });
});

describe('resume the session that Clerk already has', () => {
  it('prefers the session id on the failed attempt', () => {
    expect(
      pickExistingSessionId(
        [{ existingSession: { sessionId: 'sess_from_attempt' } }],
        ['sess_from_client'],
      ),
    ).toBe('sess_from_attempt');
  });

  it('falls back to the client session list', () => {
    expect(pickExistingSessionId([null, undefined], [null, 'sess_from_client'])).toBe(
      'sess_from_client',
    );
  });

  it('returns null when no session id is known', () => {
    expect(pickExistingSessionId([{}], [null, undefined])).toBeNull();
  });
});

describe('duplicate submission prevention', () => {
  it('allows one attempt at a time', () => {
    const flight = createSingleFlight();
    expect(flight.begin()).toBe(true);
    expect(flight.begin()).toBe(false);
    expect(flight.active).toBe(true);
  });

  it('allows a new attempt after the first one ends', () => {
    const flight = createSingleFlight();
    expect(flight.begin()).toBe(true);
    flight.end();
    expect(flight.active).toBe(false);
    expect(flight.begin()).toBe(true);
  });

  it('both auth pages guard their OAuth and password handlers', () => {
    expect(authPages).toContain('createSingleFlight');
    expect(authPages).toContain('shouldStartAuthRequest');
    expect(authPages.match(/flight\.current\.begin\(\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(authPages.match(/const guard = flight\.current;/g)?.length).toBe(2);
    expect(authPages.match(/guard\.begin\(\)/g)?.length).toBe(2);
  });
});

describe('Google SSO flow', () => {
  it('uses the Core 3 sso method with the callback and app routes', () => {
    expect(authPages).toContain('signIn.sso({');
    expect(authPages).toContain('signUp.sso({');
    expect(authPages).toContain("redirectCallbackUrl: '/sso-callback'");
    expect(authPages).toContain("redirectUrl: '/app'");
  });

  it('does not create a second attempt on the other resource', () => {
    // The callback component transfers between sign-in and sign-up.
    expect(authPages).not.toContain('signUp?.sso(');
    expect(authPages).not.toContain('signIn?.sso(');
  });

  it('recovers from a session_exists error instead of showing it', () => {
    expect(authPages).toContain('isAlreadySignedInError(clerkCode(attempt.error))');
    expect(authPages).toContain('activateExistingSession([signIn, signUp])');
  });
});

describe('email/password login', () => {
  it('submits the password for the typed email and finalizes', () => {
    expect(authPages).toContain('signIn.password({ emailAddress: email.trim(), password })');
    expect(authPages).toContain('signIn.finalize(');
    expect(authPages).toContain('signUp.password({ emailAddress: email.trim(), password })');
    expect(authPages).toContain('signUp.finalize(');
  });
});

describe('SSO callback completion', () => {
  it('does not mount the callback handler on top of an active session', () => {
    expect(authPages).toContain('{isLoaded && !isSignedIn ? (');
    expect(authPages).toContain('<HandleSSOCallback');
  });

  it('finishes the callback and routes to the app', () => {
    expect(authPages).toContain('navigateToApp={({ decorateUrl }) => afterAuth(decorateUrl)}');
    expect(authPages).toContain("navigate('/app', { replace: true })");
  });
});

describe('dashboard redirect', () => {
  it('moves a signed-in user off the auth pages', () => {
    expect(shouldRedirectToApp(true, true)).toBe(true);
    expect(shouldRedirectToApp(true, false)).toBe(false);
  });

  it('guards the dashboard and returns signed-out users to sign-in', () => {
    const protectedRoute = readFileSync('src/auth/ProtectedRoute.tsx', 'utf8');
    expect(protectedRoute).toContain('Navigate to="/sign-in"');
    expect(protectedRoute).toContain('isSignedIn');
  });

  it('keeps the dashboard route behind the guard', () => {
    const app = readFileSync('src/app/App.tsx', 'utf8');
    expect(app).toContain('element={<ProtectedRoute />}');
    expect(app).toContain('path="/app"');
  });
});
