// What happens when the app or GitHub misbehaves, with real requests to fake servers on this computer.
import type { RequestListener } from 'node:http';

import { expect, onTestFinished, test, vi } from 'vitest';

import { AppError, createAppClient } from '../src/appClient.js';
import { createGithubClient, GithubError } from '../src/githubClient.js';
import { retryAfter } from '../src/retry.js';
import { connectTo } from './connect.js';
import { appReport, json, KEY, NAMES, startFakeApp, TOKEN } from './fakeApp.js';

const REPO = 'someone/practice';
const hang: RequestListener = () => {};
const hangUp: RequestListener = (request) => void request.socket.destroy();
const limited =
  (status: number, wait: string): RequestListener =>
  (_request, response) =>
    void response.writeHead(status, { 'Retry-After': wait }).end('{}');

/** Answers with each reply in turn, then the last one again. `times` is when each request arrived. */
async function startWith(...replies: RequestListener[]) {
  const times: number[] = [];
  const url = await startFakeApp((request, response) => {
    times.push(Date.now());
    replies[Math.min(times.length, replies.length) - 1]!(request, response);
  });
  return { url, times };
}

const listReports = (appUrl: string, retryWaitMs = 1) =>
  createAppClient({ appUrl, feedbackKey: KEY }, { timeoutMs: 1000, retryWaitMs }).listReports();
const listIssues = (apiUrl: string) =>
  createGithubClient({ repo: REPO, token: TOKEN, mustBePrivate: false }, { apiUrl, timeoutMs: 1000, retryWaitMs: 1 }).listIssues();

test.each([
  ['a hang', hang],
  ['a lost connection', hangUp],
  ['a 500', json(500, {})],
  ['a 429 that does not say how long to wait', json(429, {})],
])('a read works after %s', async (_name, problem) => {
  const app = await startWith(problem, json(200, [appReport()]));
  expect(await listReports(app.url)).toHaveLength(1);
  expect(app.times).toHaveLength(2);
  const github = await startWith(problem, json(200, []));
  expect(await listIssues(github.url)).toEqual([]);
  expect(github.times).toHaveLength(2);
});

test('a read stops after 3 retries, and waits longer each time', async () => {
  const { url, times } = await startWith(json(500, {}));
  await expect(listReports(url, 50)).rejects.toMatchObject({ kind: 'server' });
  expect(times).toHaveLength(4);
  const waits = times.slice(1).map((time, i) => time - times[i]!);
  for (const [i, least] of [50, 100, 200].entries()) expect(waits[i]).toBeGreaterThanOrEqual(least - 5); // clocks round
});

test.each([429, 403])('a %i with Retry-After is not tried again sooner than it says', async (status) => {
  const { url, times } = await startWith(limited(status, '1'), json(200, []));
  expect(await listIssues(url)).toEqual([]);
  expect(times).toHaveLength(2);
  expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(990);
});

test('a long Retry-After is passed on to the user instead of waited for', async () => {
  const { url, times } = await startWith(limited(429, '60'));
  const error = await listIssues(url).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(GithubError);
  expect(error).toMatchObject({ kind: 'limited', message: expect.stringContaining('a wait of 60 seconds') });
  expect(times).toHaveLength(1);
});

test('Retry-After can be seconds or a date, and nonsense is ignored', () => {
  const read = (value: string) => retryAfter(new Headers({ 'Retry-After': value }));
  expect(read('7')).toBe(7);
  const inTenSeconds = read(new Date(Date.now() + 10_000).toUTCString());
  expect(inTenSeconds).toBeGreaterThanOrEqual(9); // the date has no milliseconds
  expect(inTenSeconds).toBeLessThanOrEqual(10);
  expect(read('Mon, 01 Jan 2024 00:00:00 GMT')).toBe(0);
  expect(read('soon')).toBeUndefined();
  expect(retryAfter(new Headers())).toBeUndefined();
});

test('an expired key is tried once', async () => {
  const { url, times } = await startWith(json(401, {}));
  const error = await listReports(url).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  expect(error).toMatchObject({ kind: 'refused' });
  expect(times).toHaveLength(1);
});

test.each([403, 404, 422])('a %i is tried once', async (status) => {
  const { url, times } = await startWith(json(status, {}));
  await expect(listIssues(url)).rejects.toBeInstanceOf(GithubError);
  expect(times).toHaveLength(1);
});

/** The create_issue tool, with a fake GitHub that never answers a create. `saves` is whether it makes the issue anyway. */
async function createWithoutAnAnswer(saves: boolean) {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const issues: object[] = [];
  let creates = 0;
  const apiUrl = await startFakeApp(async (request, response) => {
    if (request.method !== 'POST') return json(200, issues)(request, response);
    creates++;
    let text = '';
    for await (const chunk of request) text += chunk;
    const number = issues.length + 1;
    if (saves) issues.push({ ...JSON.parse(text), number, state: 'open', created_at: '2027-01-02T10:00:00Z' });
  });
  const github = createGithubClient({ repo: REPO, token: TOKEN, mustBePrivate: false }, { apiUrl, timeoutMs: 1000, retryWaitMs: 1 });
  const { call } = await connectTo(
    { listReportNames: async () => [], getReportNames: async (id) => ({ id, names: NAMES }) },
    github,
  );
  const create = () => call('create_issue', { report_ids: [1, 2], title: 'Map pins move', body: 'On zoom.' });
  return { create, issues, creates: () => creates };
}

test('a timeout after GitHub already created the issue ends with exactly one issue', async () => {
  const { create, issues, creates } = await createWithoutAnAnswer(true);
  const first = await create();
  expect(first.isError).toBe(false);
  expect(first.text).toContain('Created issue #1');
  expect((await create()).text).toContain('Already filed');
  expect(issues).toHaveLength(1);
  expect(creates()).toBe(1);
});

test('a timeout with no issue to be found stops and tells the user, and nothing is sent again', async () => {
  const { create, creates } = await createWithoutAnAnswer(false);
  const first = await create();
  expect(first.isError).toBe(true);
  expect(first.text).toContain('may or may not exist');
  expect((await create()).text).toContain('The user needs to look on GitHub');
  expect(creates()).toBe(1);
});
