/**
 * @file storageManager.ts
 * @description The signed-in user as the SDK keeps it: the JWT cookie, the
 * wallet address and shared email in localStorage, and a redirect's email
 * request in sessionStorage.
 */

import { jwtDecode } from 'jwt-decode';
import type { EmailRequest } from '../types/common.types';

const DEFAULT_COOKIE_EXPIRATION_DAYS = 14; // Default expiration for cookies is 2 weeks

const getExpiration = (jwt: string) => {
  let expirationDate = new Date();
  const decoded = jwtDecode(jwt);
  if (decoded.exp) {
    expirationDate = new Date(decoded.exp * 1000);
  } else {
    expirationDate.setDate(expirationDate.getDate() + DEFAULT_COOKIE_EXPIRATION_DAYS);
  }
  return expirationDate;
};

export const createCookieString = (name: string, jwt: string): string => {
  const expires = getExpiration(jwt);
  let cookieString = `${name}=${jwt}; expires=${expires.toUTCString()}; path=/`;
  if (window.location.hostname !== 'localhost') {
    cookieString += '; SameSite=None; Secure';
  }
  return cookieString;
};

// Three base64url segments: anything else (a `;` above all) could add cookie
// attributes when written into the cookie string.
const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/;

export const storeJWTInCookies = (jwt: string): void => {
  if (!JWT_SHAPE.test(jwt)) return;
  document.cookie = createCookieString('dimo_auth_token', jwt);
  // A stored token is a completed login (authResponse or redirect return).
  clearLoggedOut();
};

export const isValidCookieStringValue = (str: string | null | undefined): str is string => {
  return !!str && str !== 'undefined' && str !== 'null';
};

// The auth provider reads the stored user through useSyncExternalStore, so
// every write notifies it. Without this the email reached React a render after
// the login response, and getEmail() in onSuccess threw.
const storedUserListeners = new Set<() => void>();

export const subscribeToStoredUser = (listener: () => void): (() => void) => {
  storedUserListeners.add(listener);
  return () => {
    storedUserListeners.delete(listener);
  };
};

const notifyStoredUser = (): void => {
  storedUserListeners.forEach((listener) => listener());
};

export const storeWalletAddressInLocalStorage = (
  walletAddress: string | null | undefined
): void => {
  if (!isValidCookieStringValue(walletAddress)) return;
  localStorage.setItem(`dimo_wallet_address`, walletAddress);
  notifyStoredUser();
};

export const storeEmailInLocalStorage = (email: string): void => {
  if (!isValidCookieStringValue(email)) return;
  localStorage.setItem(`dimo_user_email`, email);
  notifyStoredUser();
};

/** Drops the stored email, e.g. when the latest login didn't share it. */
export const clearEmailFromLocalStorage = (): void => {
  localStorage.removeItem(`dimo_user_email`);
  notifyStoredUser();
};

export const getJWTFromCookies = (): string | null => {
  const cookie = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`dimo_auth_token=`));
  return cookie ? cookie.split('=')[1] : null;
};

// Reads run during render now, so a blocked localStorage (private mode, site
// data disabled) must not throw.
const readLocalStorage = (key: string): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const getWalletAddressFromLocalStorage = (): string | null => {
  return readLocalStorage('dimo_wallet_address');
};

export const getEmailFromLocalStorage = (): string | null => {
  return readLocalStorage('dimo_user_email');
};

export const clearSessionData = (): void => {
  // Same path as when it was set, or a page under a subpath keeps the token.
  document.cookie = `dimo_auth_token=; Max-Age=0; path=/`;
  try {
    localStorage.removeItem(`dimo_wallet_address`);
    localStorage.removeItem(`dimo_user_email`);
  } catch {
    // storage unavailable
  }
  notifyStoredUser();
};

// Set by logout(); login buttons ask for the account chooser while it is set.
// It stays until a login stores a token, so a blocked popup, a closed chooser
// or an abandoned redirect doesn't let the login's own session sign the
// previous account straight back in. localStorage, so it reaches other tabs.
const LOGGED_OUT_KEY = 'dimo_logged_out';

export const markLoggedOut = (): void => {
  try {
    localStorage.setItem(LOGGED_OUT_KEY, '1');
  } catch {
    // storage unavailable
  }
};

export const isLoggedOut = (): boolean => {
  try {
    return localStorage.getItem(LOGGED_OUT_KEY) !== null;
  } catch {
    return false;
  }
};

export const clearLoggedOut = (): void => {
  try {
    localStorage.removeItem(LOGGED_OUT_KEY);
  } catch {
    // storage unavailable
  }
};

// Redirect mode: the nonce sent with the redirect, which the login returns as
// `dimoState`. Only a return carrying it is this tab's own (useRedirectReturn).
const REDIRECT_STATE_KEY = 'dimo_redirect_state';

/**
 * The nonce for the redirect about to start: the app's own `dimoState` (an app
 * DID's attempt id, made unguessable by its backend), else a fresh one.
 * Undefined without storage.
 */
export const startRedirectState = (appState?: string): string | undefined => {
  try {
    let state = appState;
    if (!state) {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      state = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    sessionStorage.setItem(REDIRECT_STATE_KEY, state);
    return state;
  } catch {
    return undefined;
  }
};

/** True for the return this tab started; the nonce is then used up. */
export const takeRedirectState = (returned: string | null): boolean => {
  try {
    const expected = sessionStorage.getItem(REDIRECT_STATE_KEY);
    if (!expected || returned !== expected) return false;
    sessionStorage.removeItem(REDIRECT_STATE_KEY);
    return true;
  } catch {
    return false;
  }
};

// A redirect login returns on a fresh page load, so the button's email request
// is kept in sessionStorage for the return trip. Blocked storage just means
// the return is handled as an email-asking request.
const EMAIL_REQUEST_KEY = 'dimo_email_request';

export const rememberEmailRequest = (emailRequest?: EmailRequest): void => {
  try {
    if (emailRequest) sessionStorage.setItem(EMAIL_REQUEST_KEY, emailRequest);
    else sessionStorage.removeItem(EMAIL_REQUEST_KEY);
  } catch {
    // storage unavailable
  }
};

/** The request the last redirect was made with; the next redirect overwrites it. */
export const getRememberedEmailRequest = (): EmailRequest | undefined => {
  try {
    const value = sessionStorage.getItem(EMAIL_REQUEST_KEY);
    return value === 'none' || value === 'optional' || value === 'required'
      ? value
      : undefined;
  } catch {
    return undefined;
  }
};
