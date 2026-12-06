import { AuthParam } from '@enums/index';
import {
  AuthPayload,
  CloudEventAgreement,
  BaseAuthParams,
  DimoActionPayload,
  SignMessageData,
  TransactionData,
} from '@dimo-types/index';
import { rememberEmailRequest, startRedirectState } from '@storage/storageManager';
import { appSignInParamsError } from '@utils/appSignIn';

// Every value here goes into the query string, so cloudEvent is pre-encoded.
type RedirectAuthData = BaseAuthParams &
  Omit<DimoActionPayload, 'cloudEvent'> & { cloudEvent?: string };

const appendParams = (
  params: URLSearchParams,
  key: string,
  value: RedirectAuthData[keyof RedirectAuthData]
) => {
  if (value) {
    if (Array.isArray(value)) {
      value.forEach((item) => params.append(key, item));
    } else {
      params.append(key, String(value));
    }
  }
};

const addParams = (
  data: RedirectAuthData,
  params: URLSearchParams,
  paramsToAdd: Array<keyof RedirectAuthData>
) => {
  paramsToAdd.forEach((param) => {
    appendParams(params, param, data[param]);
  });
};

const transformTransactionData = (
  transactionData: TransactionData | string | undefined
) => {
  if (!transactionData) return undefined;
  if (typeof transactionData === 'string') return transactionData;

  const serializedTransactionData = encodeURIComponent(
    JSON.stringify(transactionData)
  );

  if (serializedTransactionData.length > 1000) {
    console.warn(
      'Serialized transactionData is too large for a URL parameter.'
    );
    return undefined;
  }

  return serializedTransactionData;
};

const transformMessageData = (
  messageData: SignMessageData | string | undefined
) => {
  if (!messageData) return undefined;
  if (typeof messageData === 'string') return messageData;

  const serializedMessageData = encodeURIComponent(JSON.stringify(messageData));

  if (serializedMessageData.length > 1000) {
    console.warn(
      'Serialized messageData is too large for a URL parameter. Pass a 32-byte hash via { raw } instead.'
    );
    return undefined;
  }

  return serializedMessageData;
};

const transformCloudEvent = (cloudEvent: CloudEventAgreement[] | undefined) => {
  if (!cloudEvent) return undefined;
  const serializedCloudEvent = encodeURIComponent(JSON.stringify(cloudEvent));
  // Unlike transactionData this is never dropped: sharing without the requested
  // documents would silently grant less than the app asked for.
  // URLSearchParams escapes the encoded string again; measure what's sent.
  const sentLength = new URLSearchParams({
    cloudEvent: serializedCloudEvent,
  }).toString().length;
  if (sentLength > 2000) {
    console.warn(
      'Serialized cloudEvent is large for a URL parameter; long `ids` lists may exceed server URL limits.'
    );
  }
  return serializedCloudEvent;
};

export const redirectAuth = (payload: AuthPayload, data: DimoActionPayload) => {
  const { dimoLogin } = payload;

  const invalid = appSignInParamsError(payload);
  if (invalid) {
    payload.onError(invalid);
    return;
  }

  // The login returns it as `dimoState`; without it the return can't be told
  // from a forged link, so it wouldn't be accepted. An app DID's own state
  // (its backend's attempt id) is used as it is.
  const dimoState = startRedirectState(payload.dimoState);
  if (!dimoState) {
    payload.onError(new Error('Redirect mode needs sessionStorage, which this browser blocks'));
    return;
  }

  const baseData: RedirectAuthData = {
    ...payload,
    ...data,
    transactionData: transformTransactionData(data.transactionData),
    messageData: transformMessageData(data.messageData),
    cloudEvent: transformCloudEvent(data.cloudEvent),
  };

  const params = new URLSearchParams();

  addParams(baseData, params, [
    AuthParam.AltTitle,
    AuthParam.BrandName,
    AuthParam.ClientId,
    AuthParam.CloudEvent,
    AuthParam.EmailRequest,
    AuthParam.EntryState,
    AuthParam.ExpirationDate,
    AuthParam.ForceEmail,
    AuthParam.Jkt,
    AuthParam.Language,
    AuthParam.LoginHint,
    AuthParam.MessageData,
    AuthParam.Onboarding,
    AuthParam.PermissionTemplateId,
    AuthParam.Permissions,
    AuthParam.PowertrainTypes,
    AuthParam.Prompt,
    AuthParam.RedirectUri,
    AuthParam.PrivacyPolicyUrl,
    AuthParam.TosUrl,
    AuthParam.TransactionData,
    AuthParam.Utm,
    AuthParam.VehicleMakes,
    AuthParam.Vehicles,
  ]);

  // v1: fragment is opt-in, and `query` is never sent (a login that doesn't
  // know the parameter answers in the query). An app DID's sign-in code is a
  // credential, so with jkt the fragment is the default; an explicit choice
  // is sent as it is, `query` included, so it beats the login's own
  // fragment default for app DIDs.
  const responseMode =
    payload.responseMode ?? (payload.jkt ? 'fragment' : undefined);
  if (responseMode === 'fragment') {
    if (payload.redirectUri?.includes('#')) {
      console.warn(
        "responseMode 'fragment' can't be used with a redirect URI that contains '#'; the login will answer in the query."
      );
    }
    params.append(AuthParam.ResponseMode, 'fragment');
  } else if (responseMode === 'query' && payload.jkt) {
    params.append(AuthParam.ResponseMode, 'query');
  }

  params.append('dimoState', dimoState);

  // The login's answer comes back on a fresh page load; remember what this
  // button asked for so `none` can be honoured then (useRedirectReturn).
  rememberEmailRequest(payload.emailRequest);

  // Construct the full URL
  window.location.href = `${dimoLogin}?${params.toString()}`;
};
