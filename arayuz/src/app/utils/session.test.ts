import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { apiFetch, logoutSession, setAuthToken, getAuthToken, onAuthChange } from './api';
import { setCached, getCached } from './apiCache';

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

it('revokes before clearing local credentials', async () => {
  setAuthToken('old');
  vi.stubGlobal('fetch', vi.fn(async () => {
    expect(getAuthToken()).toBe('old');
    return { ok: true, status: 204 };
  }));
  expect(await logoutSession()).toBe(true);
  expect(getAuthToken()).toBeNull();
});

it('keeps credentials and offers retry when revocation fails', async () => {
  setAuthToken('old');
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  await expect(logoutSession()).rejects.toThrow('Çıkış tamamlanamadı');
  expect(getAuthToken()).toBe('old');
});

it.each([200, 401])('discards an old session response with status %s', async (status) => {
  setAuthToken('old');
  vi.stubGlobal('fetch', vi.fn(async () => {
    setAuthToken('new');
    return { ok: status === 200, status };
  }));
  await expect(apiFetch('/api/me/')).rejects.toThrow('Oturum değişti');
  expect(getAuthToken()).toBe('new');
});

it('does not clear a new login when an old logout finishes', async () => {
  setAuthToken('old');
  vi.stubGlobal('fetch', vi.fn(async () => {
    setAuthToken('new');
    return { ok: true, status: 204 };
  }));
  expect(await logoutSession()).toBe(false);
  expect(getAuthToken()).toBe('new');
});

it('invalidates cached user data on another tab token change', () => {
  const callback = vi.fn();
  const unsubscribe = onAuthChange(callback);
  setCached('me', { private: true });
  window.dispatchEvent(new StorageEvent('storage', { key: 'token' }));
  expect(callback).toHaveBeenCalledOnce();
  expect(getCached('me')).toBeNull();
  unsubscribe();
});
