import type { AppSignInParams } from '@dimo-types/index';

// An RFC 7638 SHA-256 thumbprint: 32 bytes, base64url without padding. The
// login refuses any other jkt.
const JKT = /^[A-Za-z0-9_-]{43}$/;

// What the login keeps as dimoState. It drops anything else, so the answer
// would come back without it.
const DIMO_STATE = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * Why the app's `jkt` or `dimoState` can't be sent, or undefined when both
 * are absent or well formed (`jkt` needs `dimoState`). Checked before the popup opens or the page
 * leaves, so a bad value reaches `onError` instead of the login's error
 * screen, or a return the SDK would refuse.
 */
export const appSignInParamsError = ({
  jkt,
  dimoState,
}: AppSignInParams): Error | undefined => {
  if (jkt !== undefined && !JKT.test(jkt)) {
    return new Error(
      'jkt must be the RFC 7638 thumbprint of your DPoP key: 43 base64url characters'
    );
  }
  // The code comes back with dimoState, the attempt id the backend finds the
  // key by; without it the code can't be redeemed.
  if (jkt !== undefined && dimoState === undefined) {
    return new Error(
      'jkt needs a dimoState: the id your backend keeps the DPoP key under'
    );
  }
  if (dimoState !== undefined && !DIMO_STATE.test(dimoState)) {
    return new Error(
      'dimoState must be 16 to 128 characters of A-Z, a-z, 0-9, _ and -'
    );
  }
  return undefined;
};
