import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  isAlreadySignedInError,
  resolveAuthDestination,
  shouldRedirectToApp,
} from '../src/lib/authRedirect';

describe('redirect a signed-in user to the dashboard', () => {
  it('redirects when Clerk is loaded and a session exists', () => {
    expect(shouldRedirectToApp(true, true)).toBe(true);
  });

  it('does not redirect before Clerk has loaded', () => {
    expect(shouldRedirectToApp(false, false)).toBe(false);
    expect(shouldRedirectToApp(false, true)).toBe(false);
  });

  it('keeps the form for a signed-out user', () => {
    expect(shouldRedirectToApp(true, false)).toBe(false);
    expect(shouldRedirectToApp(true, undefined)).toBe(false);
  });
});

describe('destination after finalize', () => {
  it('uses the router for a relative path', () => {
    const next = resolveAuthDestination((url) => url);
    expect(next).toEqual({ url: '/app', external: false });
  });

  it('uses the browser for a decorated absolute URL', () => {
    const next = resolveAuthDestination(() => 'https://envnook.test/app');
    expect(next.external).toBe(true);
    expect(next.url).toBe('https://envnook.test/app');
  });

  it('passes the destination through decorateUrl', () => {
    let seen = '';
    const next = resolveAuthDestination((url) => {
      seen = url;
      return url;
    }, '/app');
    expect(seen).toBe('/app');
    expect(next.url).toBe('/app');
  });
});

describe('Clerk "already signed in" responses', () => {
  it('treats both Clerk codes as success', () => {
    expect(isAlreadySignedInError('session_exists')).toBe(true);
    expect(isAlreadySignedInError('already_signed_in')).toBe(true);
  });

  it('does not treat a real error as success', () => {
    expect(isAlreadySignedInError('form_password_incorrect')).toBe(false);
    expect(isAlreadySignedInError(null)).toBe(false);
    expect(isAlreadySignedInError(undefined)).toBe(false);
  });
});

describe('auth pages use the Clerk Core 3 API', () => {
  const source = readFileSync('src/pages/AuthPages.tsx', 'utf8');

  it('does not import the legacy Core 2 hooks', () => {
    expect(source).not.toContain('@clerk/react/legacy');
    expect(source).not.toContain('authenticateWithRedirect');
    expect(source).not.toContain('prepareEmailAddressVerification');
  });

  it('finalizes the session and routes to the app', () => {
    expect(source).toContain('signIn.finalize(');
    expect(source).toContain('signUp.finalize(');
    expect(source).toContain('shouldRedirectToApp(');
    expect(source).toContain('<HandleSSOCallback');
  });

  it('uses the OAuth SSO method for Google and GitHub', () => {
    expect(source).toContain('signIn.sso(');
    expect(source).toContain('signUp.sso(');
    expect(source).toContain("'oauth_google'");
    expect(source).toContain("'oauth_github'");
  });
});
