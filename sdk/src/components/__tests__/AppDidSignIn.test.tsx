/**
 * Sign-in for an app DID through the public API: the buttons' `jkt` and
 * `dimoState` props reach the login the right way for each mode, and the
 * answer reaches `onSuccess` (popup) or the provider's `onAppSignIn`
 * (redirect). The message-level and URL-level cases are in eventHandler,
 * redirectAuth and useRedirectReturn's tests.
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DimoSDKModes,
  EntryState,
  EventTypes,
  MessageEventType,
} from '@enums/index';
import { startRedirectState } from '@storage/storageManager';
import {
  DimoAuthProvider,
  initializeDimoSDK,
  LoginWithDimo,
  ShareVehiclesWithDimo,
  type AppSignInData,
  type AuthData,
} from '../../index';

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LOGIN = 'https://login.dimo.org';
const APP = 'did:dimo:app';
const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';
const STATE = 'attempt_0123456789abcdef';
const CAR = 'did:dimo:car1';
const GRANT = 'at://did:dimo:person/grant/1';

// The props type-check as the docs use them.
const typed = (
  <DimoAuthProvider
    onAppSignIn={({ signInCode, dimoState, grants }: AppSignInData) => {
      void signInCode.length;
      void dimoState.length;
      void grants?.length;
    }}
  >
    <LoginWithDimo
      mode={DimoSDKModes.POPUP}
      jkt={JKT}
      dimoState={STATE}
      onSuccess={({ signInCode, dimoState, grants }: AuthData) => {
        void signInCode?.length;
        void dimoState?.length;
        void grants?.length;
      }}
      onError={() => {}}
    />
  </DimoAuthProvider>
);

describe('app DID sign-in through the buttons', () => {
  let container: HTMLDivElement;
  let root: Root;
  let popup: {
    closed: boolean;
    focus: () => void;
    close: () => void;
    postMessage: ReturnType<typeof vi.fn>;
  };

  const render = (element: React.ReactElement) =>
    act(() => {
      root.render(element);
    });

  const click = () =>
    act(() => {
      container.querySelector('button')!.click();
    });

  // A message from the popup, as the login sends it.
  const fromLogin = (data: Record<string, unknown>) =>
    act(() => {
      const event = new Event('message');
      Object.defineProperties(event, {
        data: { value: { mode: 'popup', ...data } },
        origin: { value: LOGIN },
        source: { value: popup },
      });
      window.dispatchEvent(event);
    });

  const sent = () => popup.postMessage.mock.calls.map(([message]) => message);

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline')))
    );
    popup = {
      closed: false,
      focus: vi.fn(),
      close: vi.fn(),
      postMessage: vi.fn(),
    };
    vi.stubGlobal(
      'open',
      vi.fn(() => popup)
    );
    initializeDimoSDK({ clientId: APP, redirectUri: 'https://app.example/cb' });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    // Stops the popup's listener, so it answers no later test.
    popup.closed = true;
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it('builds the typed element', () => {
    expect(React.isValidElement(typed)).toBe(true);
  });

  it('popup login: jkt and dimoState go with AUTH_INIT; onSuccess gets the code', () => {
    const onSuccess = vi.fn();
    render(
      <DimoAuthProvider>
        <LoginWithDimo
          mode={DimoSDKModes.POPUP}
          jkt={JKT}
          dimoState={STATE}
          onSuccess={onSuccess}
          onError={vi.fn()}
        />
      </DimoAuthProvider>
    );
    click();
    fromLogin({ eventType: MessageEventType.READY });
    expect(sent()[0]).toMatchObject({
      eventType: MessageEventType.AUTH_INIT,
      clientId: APP,
      entryState: EntryState.EMAIL_INPUT,
      jkt: JKT,
      dimoState: STATE,
    });

    fromLogin({
      eventType: MessageEventType.AUTH_RESPONSE,
      signInCode: 'the-code',
      dimoState: STATE,
    });
    expect(onSuccess).toHaveBeenCalledWith({
      signInCode: 'the-code',
      dimoState: STATE,
    });
  });

  it('popup share: jkt only with AUTH_INIT, never with SHARE_VEHICLES_DATA', () => {
    const onSuccess = vi.fn();
    render(
      <DimoAuthProvider>
        <ShareVehiclesWithDimo
          mode={DimoSDKModes.POPUP}
          permissionTemplateId="1"
          jkt={JKT}
          dimoState={STATE}
          onSuccess={onSuccess}
          onError={vi.fn()}
        />
      </DimoAuthProvider>
    );
    click();
    fromLogin({ eventType: MessageEventType.READY });
    fromLogin({ eventType: EventTypes.SHARE_VEHICLES_DATA });
    const [init, action] = sent();
    expect(init).toMatchObject({
      entryState: EntryState.VEHICLE_MANAGER,
      jkt: JKT,
      dimoState: STATE,
    });
    expect(action.eventType).toBe(EventTypes.SHARE_VEHICLES_DATA);
    expect(action).not.toHaveProperty('jkt');
    expect(action).not.toHaveProperty('dimoState');

    fromLogin({
      eventType: MessageEventType.AUTH_RESPONSE,
      sharedVehicles: [CAR],
      grants: [GRANT],
      signInCode: 'the-code',
      dimoState: STATE,
    });
    expect(onSuccess).toHaveBeenCalledWith({
      signInCode: 'the-code',
      dimoState: STATE,
      sharedVehicles: [CAR],
      grants: [GRANT],
    });
  });

  it('popup v1 login: AUTH_INIT has neither key', () => {
    initializeDimoSDK({
      clientId: '0xclient',
      redirectUri: 'https://app.example/cb',
    });
    render(
      <DimoAuthProvider>
        <LoginWithDimo
          mode={DimoSDKModes.POPUP}
          onSuccess={vi.fn()}
          onError={vi.fn()}
        />
      </DimoAuthProvider>
    );
    click();
    fromLogin({ eventType: MessageEventType.READY });
    expect(sent()[0]).not.toHaveProperty('jkt');
    expect(sent()[0]).not.toHaveProperty('dimoState');
  });

  it('redirect login: jkt and dimoState go in the login URL', () => {
    render(
      <DimoAuthProvider>
        <LoginWithDimo
          mode={DimoSDKModes.REDIRECT}
          jkt={JKT}
          dimoState={STATE}
          onSuccess={vi.fn()}
          onError={vi.fn()}
        />
      </DimoAuthProvider>
    );
    const assign = vi.fn();
    vi.stubGlobal('location', {
      set href(value: string) {
        assign(value);
      },
    });
    click();
    const url = new URL(assign.mock.calls[0][0]);
    expect(url.origin).toBe(LOGIN);
    expect(url.searchParams.get('clientId')).toBe(APP);
    expect(url.searchParams.get('entryState')).toBe(EntryState.EMAIL_INPUT);
    expect(url.searchParams.get('jkt')).toBe(JKT);
    expect(url.searchParams.get('dimoState')).toBe(STATE);
    // The app set no redirectResponseMode, so the code comes in the fragment.
    expect(url.searchParams.get('responseMode')).toBe('fragment');
  });

  it("redirect login: the app's own redirectResponseMode wins", () => {
    initializeDimoSDK({
      clientId: APP,
      redirectUri: 'https://app.example/cb',
      options: { redirectResponseMode: 'query' },
    });
    render(
      <DimoAuthProvider>
        <LoginWithDimo
          mode={DimoSDKModes.REDIRECT}
          jkt={JKT}
          dimoState={STATE}
          onSuccess={vi.fn()}
          onError={vi.fn()}
        />
      </DimoAuthProvider>
    );
    const assign = vi.fn();
    vi.stubGlobal('location', {
      set href(value: string) {
        assign(value);
      },
    });
    click();
    const url = new URL(assign.mock.calls[0][0]);
    expect(url.searchParams.getAll('responseMode')).toEqual(['query']);
  });

  it('redirect v1 login: the same parameters as before, no responseMode', () => {
    initializeDimoSDK({ clientId: '0xclient', redirectUri: 'https://app.example/cb' });
    render(
      <DimoAuthProvider>
        <LoginWithDimo mode={DimoSDKModes.REDIRECT} onSuccess={vi.fn()} onError={vi.fn()} />
      </DimoAuthProvider>
    );
    const assign = vi.fn();
    vi.stubGlobal('location', {
      set href(value: string) {
        assign(value);
      },
    });
    click();
    const url = new URL(assign.mock.calls[0][0]);
    expect([...url.searchParams.keys()]).toEqual([
      'clientId',
      'entryState',
      'redirectUri',
      'dimoState',
    ]);
  });

  it('redirect return: the provider hands the code to onAppSignIn, once', () => {
    startRedirectState(STATE);
    window.history.replaceState(
      null,
      '',
      `/cb?${new URLSearchParams({ sharedVehicles: CAR, grants: GRANT })}#signInCode=the-code&dimoState=${STATE}`
    );
    const onAppSignIn = vi.fn();
    render(
      <React.StrictMode>
        <DimoAuthProvider onAppSignIn={onAppSignIn}>
          <LoginWithDimo
            mode={DimoSDKModes.REDIRECT}
            jkt={JKT}
            onSuccess={vi.fn()}
            onError={vi.fn()}
          />
        </DimoAuthProvider>
      </React.StrictMode>
    );
    expect(onAppSignIn).toHaveBeenCalledTimes(1);
    expect(onAppSignIn).toHaveBeenCalledWith({
      signInCode: 'the-code',
      dimoState: STATE,
      sharedVehicles: [CAR],
      grants: [GRANT],
    });
    expect(window.location.hash).toBe('');
  });
});

export {};
