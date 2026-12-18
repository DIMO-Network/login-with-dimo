import { EntryState, EventTypes } from '@enums/index';
import { SignMessageData, TransactionData } from './transaction.types';
import {
  AuthData,
  DimoLanguage,
  EmailRequest,
  LoginPrompt,
  RedirectResponseMode,
  InternalDimoActionParams,
} from './common.types';

export interface EventHandlers {
  onSuccess: (data: AuthData) => void;
  onError: (error: Error) => void;
  setAuthenticated: React.Dispatch<React.SetStateAction<boolean>>;
}

export interface BaseAuthParams {
  entryState: EntryState;
  dimoLogin: string;
  /** Kept for login builds that predate `emailRequest`. */
  forceEmail: boolean;
  emailRequest?: EmailRequest;
  clientId?: string;
  redirectUri?: string;
  apiKey?: string;
  altTitle?: boolean;
  brandName?: string;
  tosUrl?: string;
  privacyPolicyUrl?: string;
  language?: DimoLanguage;
  prompt?: LoginPrompt;
  /** Redirect mode only: `fragment` asks the login to return the session in the URL fragment. */
  responseMode?: RedirectResponseMode;
  /** Pre-fills the email on the login's sign-in step. */
  loginHint?: string;
  /**
   * An app DID's DPoP key thumbprint. Who is asking, like `clientId`: it goes
   * with AUTH_INIT or in the login URL, never in the action payload.
   */
  jkt?: string;
  /** The app's id for this attempt, returned with its answer. */
  dimoState?: string;
}

export interface AuthPayload extends BaseAuthParams, EventHandlers {}

export interface DimoActionPayload extends InternalDimoActionParams {
  eventType: EventTypes;
  transactionData?: TransactionData | string;
  messageData?: SignMessageData | string;
  existingTokenId?: number;
  existingClientId?: string;
}
