import { useEffect, useState } from 'react';

import type { AppSignInData } from '@dimo-types/index';
import { isTokenExpired } from '@token/tokenManager';
import {
  clearEmailFromLocalStorage,
  clearLoggedOut,
  clearSessionData,
  getRememberedEmailRequest,
  isValidCookieStringValue,
  storeEmailInLocalStorage,
  storeJWTInCookies,
  storeWalletAddressInLocalStorage,
  takeRedirectState,
} from '@storage/storageManager';

// What the login adds to the redirect URI for the SDK. Removed once read, so
// the token isn't left in the address bar and history or read again on reload.
// signInCode is an app DID's: a credential as the token is. Other keys
// (error, transactionHash, signature, sharedVehicles, grants…) stay for the
// app to read.
const SESSION_PARAMS = ['token', 'walletAddress', 'email', 'logout', 'signInCode'];

const CONSUMED_KEYS = [...SESSION_PARAMS, 'dimoState'];

// The login's fragment is `key=value&…`. An app's own hash route has no
// `dimoState=`, so it is never read or changed.
const FRAGMENT_MARKER = /(^|&)dimoState=/;
const fragmentOf = (hash: string) => hash.replace(/^#/, '');

// Raw segments are filtered so the app's own content isn't re-encoded. A
// percent-encoded key is read but not stripped; the login never emits one.
const stripFragment = (hash: string, keys: string[]): string => {
  const raw = fragmentOf(hash);
  if (!FRAGMENT_MARKER.test(raw)) return hash;
  const rest = raw
    .split('&')
    .filter((part) => !keys.includes(part.split('=')[0]));
  return rest.length ? `#${rest.join('&')}` : '';
};

// Removes `keys` (all the consumed keys by default) from both the query and
// the fragment.
const cleanAddressBar = (keys: string[] = CONSUMED_KEYS) => {
  const query = new URLSearchParams(window.location.search);
  keys.forEach((key) => query.delete(key));
  const search = query.toString();
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${search ? `?${search}` : ''}${stripFragment(window.location.hash, keys)}`
  );
};

const carriesSession = (p: URLSearchParams) =>
  SESSION_PARAMS.some((key) => p.has(key));

/** A comma-joined list from the login's redirect, or undefined. */
const listParam = (value: string | null) => (value ? value.split(',') : undefined);

export interface RedirectReturn {
  tokenStored: boolean;
  logout: boolean;
  /** An app DID's answer, for DimoAuthProvider's onAppSignIn. */
  appSignIn?: AppSignInData;
}

/**
 * Handles the login's redirect back: stores the session it returns, or clears
 * it for a logout; an app DID's sign-in code is returned, not stored. Only for
 * a redirect this tab started, whose `dimoState` matches the one redirectAuth
 * kept: anyone can link to the app with a token, wallet, email or sign-in code
 * of their choosing, or with `logout=true`.
 *
 * The session comes back in the query, or in the fragment when the app opted
 * into `redirectResponseMode: 'fragment'`. A fragment is used only when it
 * carries the matching `dimoState`, and is preferred when both do. Once the
 * state matches, the consumed keys are always removed from both places.
 */
export const consumeRedirectReturn = (): RedirectReturn => {
  const nothing = { tokenStored: false, logout: false };
  const rawFragment = fragmentOf(window.location.hash);
  const sources = [
    ...(FRAGMENT_MARKER.test(rawFragment) ? [new URLSearchParams(rawFragment)] : []),
    new URLSearchParams(window.location.search),
  ].filter(carriesSession);
  if (!sources.length) return nothing;

  // `find` stops at the first match, which uses the nonce up.
  const params = sources.find((p) => takeRedirectState(p.get('dimoState')));
  if (!params) {
    // A sign-in code from an attempt this tab didn't start is still a live
    // credential for its 5 minutes, redeemable through the app's backend by
    // whoever started that attempt: don't leave it in the address bar or
    // history. The rest stays as it was.
    if (sources.some((p) => p.has('signInCode'))) cleanAddressBar(['signInCode']);
    console.warn("Ignored a Login with DIMO return this page didn't start.");
    return nothing;
  }

  if (params.get('logout') === 'true') {
    clearSessionData();
    cleanAddressBar();
    return { tokenStored: false, logout: true };
  }

  // An app DID's answer has no token: a sign-in code for the app's backend.
  // A share's cars and grants are in the query (a fragment carries only the
  // code and dimoState) and stay there, as v1's sharedVehicles do.
  const signInCode = params.get('signInCode');
  if (signInCode) {
    const query = new URLSearchParams(window.location.search);
    const sharedVehicles = listParam(params.get('sharedVehicles') ?? query.get('sharedVehicles'));
    const grants = listParam(params.get('grants') ?? query.get('grants'));
    // A completed sign-in ends the account chooser logout() asked for.
    clearLoggedOut();
    cleanAddressBar();
    return {
      ...nothing,
      appSignIn: {
        signInCode,
        dimoState: params.get('dimoState') as string,
        ...(sharedVehicles && { sharedVehicles }),
        ...(grants && { grants }),
      },
    };
  }

  const token = params.get('token');
  if (!token || isTokenExpired(token)) {
    cleanAddressBar();
    return nothing;
  }
  storeJWTInCookies(token);

  const walletAddress = params.get('walletAddress');
  storeWalletAddressInLocalStorage(walletAddress);

  // A button that asked for no email leaves the stored one as it was.
  if (getRememberedEmailRequest() !== 'none') {
    const email = params.get('email');
    if (isValidCookieStringValue(email)) {
      storeEmailInLocalStorage(email);
    } else if (walletAddress) {
      // A login (token + walletAddress) without an email means this user
      // doesn't share it, so drop any email an earlier login left.
      // Transaction and signature returns carry no walletAddress and leave
      // the stored email alone.
      clearEmailFromLocalStorage();
    }
  }
  cleanAddressBar();
  return { tokenStored: true, logout: false };
};

/**
 * Reads the login's redirect back once, on mount. An app DID's sign-in code
 * goes to `onAppSignIn`; the address bar no longer has it afterwards.
 */
export const useRedirectReturn = (onAppSignIn?: (data: AppSignInData) => void) => {
  const [isTokenStored, setIsTokenStored] = useState(false);
  const [hasLogoutParam, setHasLogoutParam] = useState(false);

  useEffect(() => {
    const { tokenStored, logout, appSignIn } = consumeRedirectReturn();
    setIsTokenStored(tokenStored);
    setHasLogoutParam(logout);
    if (!appSignIn) return;
    if (onAppSignIn) {
      onAppSignIn(appSignIn);
    } else {
      console.warn(
        'Login with DIMO returned a sign-in code, but DimoAuthProvider has no onAppSignIn to hand it to.'
      );
    }
  }, []);

  return { isTokenStored, hasLogoutParam };
};
