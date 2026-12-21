import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleMessageForPopup } from '../eventHandler';
import {
  clearSessionData,
  getJWTFromCookies,
  isLoggedOut,
  markLoggedOut,
} from '@storage/storageManager';
import { EventTypes, MessageEventType } from '@enums/index';
import type { AuthPayload, DimoActionPayload } from '@dimo-types/index';

const LOGIN_ORIGIN = 'https://login.dimo.org';
const JWT = 'x.eyJleHAiOjk5OTk5OTk5OTl9.y';
const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';
const STATE = 'attempt_0123456789abcdef';
const CAR = 'did:dimo:car1';
const GRANT = 'at://did:dimo:person/grant/1';

describe('popup lifecycle', () => {
  const onSuccess = vi.fn();
  const onError = vi.fn();
  const setAuthenticated = vi.fn();
  let popup: { closed: boolean; postMessage: ReturnType<typeof vi.fn> };
  let stops: Array<() => void>;

  // Opens a popup listener; overrides are merged into the base payload.
  const start = (overrides: Partial<AuthPayload> = {}, data?: DimoActionPayload) => {
    const basePayload = {
      clientId: 'client',
      redirectUri: 'https://app.example',
      onSuccess,
      onError,
      setAuthenticated,
      ...overrides,
    } as AuthPayload;
    const stop = handleMessageForPopup(basePayload, data, LOGIN_ORIGIN, popup as unknown as Window);
    stops.push(stop);
    return stop;
  };

  // Delivers a message from the popup, as the login page would.
  const answer = (data: Record<string, unknown>) => {
    const event = new Event('message');
    Object.defineProperties(event, {
      data: { value: data },
      origin: { value: LOGIN_ORIGIN },
      source: { value: popup },
    });
    window.dispatchEvent(event);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    popup = { closed: false, postMessage: vi.fn() };
    stops = [];
    onSuccess.mockReset();
    onError.mockReset();
    setAuthenticated.mockReset();
    localStorage.clear();
    clearSessionData();
  });

  afterEach(() => {
    stops.forEach((stop) => stop());
    vi.useRealTimers();
  });

  it('tells the app when the user closes the popup', () => {
    start();
    popup.closed = true;
    vi.advanceTimersByTime(1000 + 500);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0].message).toBe('User closed the login window');
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('lets an answer that arrives as the popup closes win', () => {
    start();
    popup.closed = true;
    vi.advanceTimersByTime(1000); // poll sees it closed; grace starts
    answer({ eventType: 'authResponse', token: JWT, mode: 'popup' });
    vi.advanceTimersByTime(500);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('says nothing after an answer, however long the popup stays closed', () => {
    start();
    answer({ eventType: 'authResponse', token: JWT, mode: 'popup' });
    popup.closed = true;
    vi.advanceTimersByTime(10_000);
    expect(onError).not.toHaveBeenCalled();
  });

  it('reports the close once', () => {
    start();
    popup.closed = true;
    vi.advanceTimersByTime(10_000);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('says nothing when the caller stops the listener', () => {
    const stop = start();
    popup.closed = true;
    vi.advanceTimersByTime(1000);
    stop();
    vi.advanceTimersByTime(10_000);
    expect(onError).not.toHaveBeenCalled();
  });

  it('sends prompt and loginHint with AUTH_INIT', () => {
    start({ prompt: 'select_account', loginHint: 'a@x.co' });
    answer({ eventType: MessageEventType.READY, mode: 'popup' });
    expect(popup.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: MessageEventType.AUTH_INIT,
        prompt: 'select_account',
        loginHint: 'a@x.co',
      }),
      LOGIN_ORIGIN
    );
  });

  it('never sends apiKey with AUTH_INIT', () => {
    start({ apiKey: 'secret' } as Partial<AuthPayload>);
    answer({ eventType: MessageEventType.READY, mode: 'popup' });
    const [message] = popup.postMessage.mock.calls[0];
    expect(message.eventType).toBe(MessageEventType.AUTH_INIT);
    expect(message).not.toHaveProperty('apiKey');
  });

  it('clears the logged-out marker when a login stores a token', () => {
    markLoggedOut();
    start();
    answer({ eventType: MessageEventType.AUTH_RESPONSE, token: JWT, mode: 'popup' });
    expect(isLoggedOut()).toBe(false);
  });

  it('keeps the marker when the login answers with an error', () => {
    markLoggedOut();
    start();
    answer({ eventType: MessageEventType.DIMO_ERROR, message: 'nope', mode: 'popup' });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(isLoggedOut()).toBe(true);
  });

  it('keeps the marker when the popup is closed without answering', () => {
    markLoggedOut();
    start();
    popup.closed = true;
    vi.advanceTimersByTime(1000 + 500);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(isLoggedOut()).toBe(true);
  });

  it('ignores an answer that arrives after the close was reported', () => {
    start();
    popup.closed = true;
    vi.advanceTimersByTime(1000 + 500);
    expect(onError).toHaveBeenCalledTimes(1);
    answer({ eventType: MessageEventType.AUTH_RESPONSE, token: JWT, mode: 'popup' });
    expect(onSuccess).not.toHaveBeenCalled();
  });

  describe('app DID sign-in', () => {
    const SHARE: DimoActionPayload = {
      eventType: EventTypes.SHARE_VEHICLES_DATA,
      permissions: '11',
    };
    const DID = { clientId: 'did:dimo:app' };
    const sent = () => popup.postMessage.mock.calls.map(([message]) => message);

    it('sends jkt and dimoState with AUTH_INIT', () => {
      start({ ...DID, jkt: JKT, dimoState: STATE });
      answer({ eventType: MessageEventType.READY, mode: 'popup' });
      expect(popup.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: MessageEventType.AUTH_INIT,
          clientId: 'did:dimo:app',
          jkt: JKT,
          dimoState: STATE,
        }),
        LOGIN_ORIGIN
      );
    });

    // The login takes jkt from AUTH_INIT only: who is asking can't be changed
    // by the action message that follows.
    it('never sends jkt with SHARE_VEHICLES_DATA', () => {
      start({ ...DID, jkt: JKT, dimoState: STATE }, SHARE);
      answer({ eventType: MessageEventType.READY, mode: 'popup' });
      answer({ eventType: EventTypes.SHARE_VEHICLES_DATA, mode: 'popup' });
      const [init, action] = sent();
      expect(init.eventType).toBe(MessageEventType.AUTH_INIT);
      expect(action).toEqual(SHARE);
      expect(action).not.toHaveProperty('jkt');
    });

    it('sends neither for a v1 request', () => {
      start({}, SHARE);
      answer({ eventType: MessageEventType.READY, mode: 'popup' });
      answer({ eventType: EventTypes.SHARE_VEHICLES_DATA, mode: 'popup' });
      const [init, action] = sent();
      expect(init).not.toHaveProperty('jkt');
      expect(init).not.toHaveProperty('dimoState');
      expect(action).toEqual(SHARE);
    });

    it('hands signInCode and dimoState to onSuccess and stores nothing', () => {
      markLoggedOut();
      start({ ...DID, jkt: JKT, dimoState: STATE });
      answer({
        eventType: MessageEventType.AUTH_RESPONSE,
        signInCode: 'the-code',
        dimoState: STATE,
        mode: 'popup',
      });
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onSuccess).toHaveBeenCalledWith({ signInCode: 'the-code', dimoState: STATE });
      expect(setAuthenticated).not.toHaveBeenCalled();
      expect(getJWTFromCookies()).toBeNull();
      expect(localStorage.getItem('dimo_wallet_address')).toBeNull();
      // A completed sign-in ends the account chooser that logout() asked for.
      expect(isLoggedOut()).toBe(false);
    });

    it("hands over a share's cars and grants with the code", () => {
      start({ ...DID, jkt: JKT, dimoState: STATE }, SHARE);
      answer({
        eventType: MessageEventType.AUTH_RESPONSE,
        sharedVehicles: [CAR],
        grants: [GRANT],
        signInCode: 'the-code',
        dimoState: STATE,
        mode: 'popup',
      });
      expect(onSuccess).toHaveBeenCalledWith({
        signInCode: 'the-code',
        dimoState: STATE,
        sharedVehicles: [CAR],
        grants: [GRANT],
      });
    });

    it('hands over a share made without jkt, which has no code', () => {
      start({ ...DID, dimoState: STATE }, SHARE);
      answer({
        eventType: MessageEventType.AUTH_RESPONSE,
        sharedVehicles: [CAR],
        grants: [GRANT],
        mode: 'popup',
      });
      expect(onSuccess).toHaveBeenCalledWith({
        dimoState: STATE,
        sharedVehicles: [CAR],
        grants: [GRANT],
      });
      expect(setAuthenticated).not.toHaveBeenCalled();
    });

    it('falls back to the dimoState it sent when the answer has none', () => {
      start({ ...DID, jkt: JKT, dimoState: STATE });
      answer({ eventType: MessageEventType.AUTH_RESPONSE, signInCode: 'the-code', mode: 'popup' });
      expect(onSuccess).toHaveBeenCalledWith({ signInCode: 'the-code', dimoState: STATE });
    });

    it('answers a v1 login as before: the token, and none of the new keys', () => {
      start();
      answer({
        eventType: MessageEventType.AUTH_RESPONSE,
        token: JWT,
        walletAddress: '0xabc',
        mode: 'popup',
      });
      expect(onSuccess.mock.calls[0][0]).toStrictEqual({ token: JWT, sharedVehicles: undefined });
      expect(setAuthenticated).toHaveBeenCalledWith(true);
      expect(getJWTFromCookies()).toBe(JWT);
    });
  });
});
