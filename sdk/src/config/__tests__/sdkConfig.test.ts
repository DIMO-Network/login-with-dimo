import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@utils/devConsoleApi', () => ({
  fetchOemBrand: vi.fn(() => Promise.resolve(null)),
}));

import { getDimoConfig, initializeDimoSDK } from '../sdkConfig';

describe('initializeDimoSDK', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('drops a deprecated apiKey and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const params = { clientId: 'client', redirectUri: 'https://app.example', apiKey: 'secret' };
    initializeDimoSDK(params);
    initializeDimoSDK(params);
    expect(getDimoConfig()).not.toHaveProperty('apiKey');
    expect(JSON.stringify(getDimoConfig())).not.toContain('secret');
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
