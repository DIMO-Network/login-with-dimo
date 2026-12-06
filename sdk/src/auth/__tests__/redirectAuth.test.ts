import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { redirectAuth } from '../redirectAuth';
import { EntryState, EventTypes } from '@enums/index';
import type { AuthPayload } from '@dimo-types/index';
import { takeRedirectState } from '@storage/storageManager';

// An RFC 7638 thumbprint: 43 base64url characters.
const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';
const STATE = 'attempt_0123456789abcdef';

const BASE: AuthPayload = {
  entryState: EntryState.EMAIL_INPUT,
  dimoLogin: 'https://login.dimo.org',
  forceEmail: false,
  clientId: 'client',
  redirectUri: 'https://app.example',
  onSuccess: vi.fn(),
  onError: vi.fn(),
  setAuthenticated: vi.fn(),
};

// Replaces window.location with an object whose href setter records the value.
const stubLocation = () => {
  const assign = vi.fn();
  vi.stubGlobal('location', {
    set href(value: string) {
      assign(value);
    },
  });
  return assign;
};

describe('redirectAuth', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('puts prompt and loginHint in the redirect query', () => {
    const assign = stubLocation();
    redirectAuth(
      { ...BASE, prompt: 'login', loginHint: 'a@x.co' },
      { eventType: EventTypes.SHARE_VEHICLES_DATA }
    );
    const url = new URL(assign.mock.calls[0][0]);
    expect(url.searchParams.get('prompt')).toBe('login');
    expect(url.searchParams.get('loginHint')).toBe('a@x.co');
  });

  it('leaves them out when the app set neither', () => {
    const assign = stubLocation();
    redirectAuth(BASE, { eventType: EventTypes.SHARE_VEHICLES_DATA });
    const url = new URL(assign.mock.calls[0][0]);
    expect(url.searchParams.has('prompt')).toBe(false);
    expect(url.searchParams.has('loginHint')).toBe(false);
  });

  it('asks for the fragment only when the app opted in', () => {
    const assign = stubLocation();
    redirectAuth(
      { ...BASE, responseMode: 'fragment' },
      { eventType: EventTypes.SHARE_VEHICLES_DATA }
    );
    const url = new URL(assign.mock.calls[0][0]);
    expect(url.searchParams.get('responseMode')).toBe('fragment');
  });

  it('sends no responseMode by default or for query', () => {
    const assign = stubLocation();
    redirectAuth(BASE, { eventType: EventTypes.SHARE_VEHICLES_DATA });
    redirectAuth(
      { ...BASE, responseMode: 'query' },
      { eventType: EventTypes.SHARE_VEHICLES_DATA }
    );
    assign.mock.calls.forEach(([href]) =>
      expect(new URL(href).searchParams.has('responseMode')).toBe(false)
    );
  });

  it('warns when fragment mode meets a redirect URI that has a #', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubLocation();
    redirectAuth(
      { ...BASE, redirectUri: 'https://app.example/#/home', responseMode: 'fragment' },
      { eventType: EventTypes.SHARE_VEHICLES_DATA }
    );
    expect(warn).toHaveBeenCalledTimes(1);
    redirectAuth(
      { ...BASE, responseMode: 'fragment' },
      { eventType: EventTypes.SHARE_VEHICLES_DATA }
    );
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  describe('app DID sign-in', () => {
    const DID_BASE: AuthPayload = { ...BASE, clientId: 'did:dimo:app' };
    const responseModeOf = (payload: AuthPayload) => {
      const assign = stubLocation();
      redirectAuth(payload, { eventType: EventTypes.SHARE_VEHICLES_DATA });
      return new URL(assign.mock.calls[0][0]).searchParams.getAll('responseMode');
    };

    // The code is a credential: kept out of the app server's logs and
    // Referer headers unless the app chose otherwise.
    it('asks for the fragment by default when jkt is set', () => {
      expect(responseModeOf({ ...DID_BASE, jkt: JKT, dimoState: STATE })).toEqual(['fragment']);
    });

    it("sends an explicit 'query', which beats the login's fragment default", () => {
      expect(
        responseModeOf({ ...DID_BASE, jkt: JKT, dimoState: STATE, responseMode: 'query' })
      ).toEqual(['query']);
    });

    it("keeps an explicit 'fragment'", () => {
      expect(
        responseModeOf({ ...DID_BASE, jkt: JKT, dimoState: STATE, responseMode: 'fragment' })
      ).toEqual(['fragment']);
    });

    it('sends no responseMode for a request without jkt', () => {
      expect(responseModeOf({ ...DID_BASE, dimoState: STATE })).toEqual([]);
      expect(responseModeOf({ ...DID_BASE, responseMode: 'query' })).toEqual([]);
    });

    it("puts jkt and the app's dimoState in the redirect query", () => {
      const assign = stubLocation();
      redirectAuth(
        { ...DID_BASE, jkt: JKT, dimoState: STATE },
        { eventType: EventTypes.SHARE_VEHICLES_DATA }
      );
      const url = new URL(assign.mock.calls[0][0]);
      expect(url.searchParams.get('jkt')).toBe(JKT);
      expect(url.searchParams.getAll('dimoState')).toEqual([STATE]);
      expect(url.searchParams.get('clientId')).toBe('did:dimo:app');
    });

    it("keeps the app's dimoState as this tab's nonce, so its return is accepted", () => {
      stubLocation();
      redirectAuth(
        { ...DID_BASE, jkt: JKT, dimoState: STATE },
        { eventType: EventTypes.SHARE_VEHICLES_DATA }
      );
      expect(takeRedirectState(STATE)).toBe(true);
    });

    it('sends jkt for a share as well', () => {
      const assign = stubLocation();
      redirectAuth(
        { ...DID_BASE, entryState: EntryState.VEHICLE_MANAGER, jkt: JKT, dimoState: STATE },
        { eventType: EventTypes.SHARE_VEHICLES_DATA, permissions: '11' }
      );
      const url = new URL(assign.mock.calls[0][0]);
      expect(url.searchParams.get('entryState')).toBe('VEHICLE_MANAGER');
      expect(url.searchParams.get('jkt')).toBe(JKT);
    });

    it('refuses a malformed jkt without leaving the page', () => {
      const assign = stubLocation();
      const onError = vi.fn();
      redirectAuth(
        { ...DID_BASE, onError, jkt: 'not-a-thumbprint' },
        { eventType: EventTypes.SHARE_VEHICLES_DATA }
      );
      expect(assign).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError.mock.calls[0][0].message).toMatch(/jkt/);
    });

    it('refuses a dimoState the login would drop', () => {
      const assign = stubLocation();
      const onError = vi.fn();
      redirectAuth(
        { ...DID_BASE, onError, jkt: JKT, dimoState: 'short' },
        { eventType: EventTypes.SHARE_VEHICLES_DATA }
      );
      expect(assign).not.toHaveBeenCalled();
      expect(onError.mock.calls[0][0].message).toMatch(/dimoState/);
    });

    // Without it the code comes back with no attempt id, and the backend
    // can't find the key to redeem it with.
    it('refuses jkt without dimoState', () => {
      const assign = stubLocation();
      const onError = vi.fn();
      redirectAuth({ ...DID_BASE, onError, jkt: JKT }, { eventType: EventTypes.SHARE_VEHICLES_DATA });
      expect(assign).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError.mock.calls[0][0].message).toMatch(/dimoState/);
      expect(sessionStorage.getItem('dimo_redirect_state')).toBeNull();
    });
  });

  it('sends no jkt and a fresh dimoState for a v1 request, as before', () => {
    const assign = stubLocation();
    redirectAuth(BASE, { eventType: EventTypes.SHARE_VEHICLES_DATA });
    const url = new URL(assign.mock.calls[0][0]);
    expect(url.searchParams.get('dimoState')).toMatch(/^[0-9a-f]{32}$/);
    expect([...url.searchParams.keys()]).toEqual([
      'clientId',
      'entryState',
      'redirectUri',
      'dimoState',
    ]);
  });
});
