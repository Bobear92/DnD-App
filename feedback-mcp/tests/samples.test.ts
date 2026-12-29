import { afterEach, expect, test, vi } from 'vitest';

import { SAMPLES, sendSamples, TEST_COPY_URL } from '../scripts/send-sample-reports.js';

afterEach(() => vi.unstubAllGlobals());

/** Stands in for the test copy. Returns the addresses called and the reports it was sent. */
function fakeTestCopy(existing: string[], { knowsAccounts = true } = {}) {
  const urls: string[] = [];
  const sent: { message: string }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    urls.push(url);
    const path = url.slice(TEST_COPY_URL.length);
    if (path === '/api/auth/login') {
      return knowsAccounts ? Response.json({ access_token: 't' }) : new Response('{}', { status: 401 });
    }
    if (path === '/api/feedback') sent.push(JSON.parse(init.body as string));
    if (path === '/api/admin/feedback') return Response.json(existing.map((message) => ({ message })));
    if (path === '/api/gm/campaigns') return Response.json([{ id: 1, world_id: 2 }]);
    return Response.json([]);
  });
  return { urls, sent };
}

test('only ever calls the test copy', async () => {
  const { urls, sent } = fakeTestCopy([]);
  expect(await sendSamples()).toBe(5);
  expect(sent.map((r) => r.message)).toEqual(SAMPLES.map((s) => s.message));
  expect(TEST_COPY_URL).toBe('http://localhost:8051');
  expect(urls.every((url) => url.startsWith(`${TEST_COPY_URL}/`))).toBe(true);
});

test('a second run sends only what is missing', async () => {
  const all = SAMPLES.map((s) => s.message);
  fakeTestCopy(all);
  expect(await sendSamples()).toBe(0);
  const { sent } = fakeTestCopy(all.slice(1));
  expect(await sendSamples()).toBe(1);
  expect(sent[0]?.message).toBe(all[0]);
});

test('sends nothing to an app that does not know the test accounts', async () => {
  const { sent } = fakeTestCopy([], { knowsAccounts: false });
  await expect(sendSamples()).rejects.toThrow('/api/auth/login answered 401');
  expect(sent).toEqual([]);
});
