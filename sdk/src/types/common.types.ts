import { TransactionReceipt } from './transaction.types';
import { Permissions } from '../enums/permission.enum';
import { DocumentAccess } from '../enums/documents.enum';

/**
 * A cloudevent agreement signed into a vehicle grant. Mirrors the SACD
 * document's agreement shape. It always covers the signed-in user's own files
 * (DIMO login sets the source), and empty or missing `ids` means every event
 * of the type.
 */
export interface CloudEventAgreement {
  eventType: string;
  ids?: string[];
  tags?: string[];
}

/**
 * Language for the DIMO login screens: `en`, `es`, `ja`, `zh-Hans` (Simplified
 * Chinese) or `zh-Hant` (Traditional Chinese). Other BCP 47 tags are matched to
 * one of these, so `ja-JP`, `zh-CN` and `zh-TW` also work. Unsupported tags
 * fall back to the user's browser language.
 */
// `string & {}` keeps editor suggestions for the known codes.
export type DimoLanguage = 'en' | 'es' | 'ja' | 'zh-Hans' | 'zh-Hant' | (string & {});

/**
 * Whether the app asks for the user's email. DIMO login asks once per app and
 * account, together with the rest of the request (or on a short "Continue to
 * {app}" step for a plain login), and remembers the answer.
 * - `none`: don't ask; `onSuccess` never includes an email.
 * - `optional` (the default): the user chooses.
 * - `required`: the user shares it to continue.
 */
export type EmailRequest = 'none' | 'optional' | 'required';

/**
 * What to ask the DIMO login for, whatever session it already has.
 * - `select_account`: show the account chooser instead of continuing as the
 *   signed-in account.
 * - `login`: require a fresh sign-in.
 * Older login builds ignore it.
 */
export type LoginPrompt = 'select_account' | 'login';

/**
 * Where the login returns the session in redirect mode. `'query'` is the
 * same as leaving it unset.
 */
export type RedirectResponseMode = 'query' | 'fragment';

export interface AuthData {
  /**
   * The user's DIMO token. An app DID (a `did:dimo` client ID) gets no token:
   * it gets `signInCode` instead.
   */
  token: string;
  /**
   * The user's email, present only when they chose to share it with this app
   * (always, once they approve, when `emailRequest` is `required`).
   */
  email?: string;
  transactionHash?: string;
  transactionReceipt?: TransactionReceipt;
  /** Vehicles the user shared: token IDs, or car DIDs for an app DID. */
  sharedVehicles?: string[];
  /** Vehicles the user stopped sharing with this app (Manage → Stop sharing). */
  revokedVehicles?: string[];
  /** Vehicles whose sharing the user extended by a year. */
  extendedVehicles?: string[];
  accountGranted?: boolean;
  signature?: `0x${string}`;
  signer?: `0x${string}`;
  /**
   * An app DID's sign-in, when the button sent `jkt`: a one-time code that
   * your backend redeems with `redeemSignInCode` and the DPoP key whose
   * thumbprint was `jkt`.
   */
  signInCode?: string;
  /** The `dimoState` the button sent, back with an app DID's answer. */
  dimoState?: string;
  /** An app DID's share: the grant URIs, one for each of `sharedVehicles`. */
  grants?: string[];
}

/**
 * Sign-in for an app DID (a `did:dimo` client ID). See "Sign in with an app
 * DID" in the README. A v1 client ID ignores both.
 */
export interface AppSignInParams {
  /**
   * The RFC 7638 thumbprint (43 base64url characters) of the P-256 DPoP key
   * your backend made for this sign-in attempt. The login then returns a
   * sign-in code bound to that key. Required for a plain login from an app
   * DID; optional for a share.
   */
  jkt?: string;
  /**
   * Your id for this attempt, 16 to 128 characters of `A-Z a-z 0-9 _ -`,
   * returned with the code so your backend can find the attempt's key.
   * Required with `jkt`. In redirect mode it is also the one-time state the
   * SDK checks on the way back; without it the SDK makes its own.
   */
  dimoState?: string;
}

/** What `DimoAuthProvider`'s `onAppSignIn` receives after a redirect back. */
export interface AppSignInData {
  /** Redeem it on your backend with `redeemSignInCode`. */
  signInCode: string;
  /** The state the redirect was sent with (yours, if you passed one). */
  dimoState: string;
  /** A share: the car DIDs shared. */
  sharedVehicles?: string[];
  /** A share: the grant URIs, one for each of `sharedVehicles`. */
  grants?: string[];
}

export interface DimoActionParams {
  permissionTemplateId?: string;
  vehicles?: string[];
  vehicleMakes?: string[];
  onboarding?: string[];
  expirationDate?: string;
  utm?: string | null;
  powertrainTypes?: string[];
  permissions?: Permissions[];
}

/**
 * Document access for the vehicle-sharing buttons (ShareVehiclesWithDimo, and
 * LoginWithDimo with permissions). Needs `permissions` or `permissionTemplateId`
 * alongside it.
 */
export interface DocumentShareParams {
  /** Documents the app can read for each shared vehicle. */
  documents?: DocumentAccess[];
  /**
   * Raw cloudevent agreements, e.g. to limit a request to specific document
   * `ids`. DIMO login signs only the `DocumentAccess` event types and drops
   * anything else.
   */
  cloudEvents?: CloudEventAgreement[];
}

export interface InternalDimoActionParams
  extends Omit<DimoActionParams, 'permissions'> {
  permissions?: string;
  cloudEvent?: CloudEventAgreement[];
}
