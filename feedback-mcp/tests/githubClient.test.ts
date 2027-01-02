import type { IncomingMessage, RequestListener } from 'node:http';

import { expect, test } from 'vitest';

import { createGithubClient, GithubError } from '../src/githubClient.js';
import { json, startFakeApp, TOKEN } from './fakeApp.js';

const REPO = 'someone/practice';

const issue = (number: number, extra: object = {}) => ({
  number,
  title: `Issue ${number}`,
  body: 'text',
  state: 'open',
  created_at: '2026-12-31T10:00:00Z',
  labels: [],
  ...extra,
});

/** A fake GitHub: the repo's own page, and `issues` for everything else. */
async function fakeGithub(issues: RequestListener, repo: unknown = { private: true }) {
  const requests: IncomingMessage[] = [];
  const url = await startFakeApp((request, response) => {
    requests.push(request);
    (request.url === `/repos/${REPO}` ? json(200, repo) : issues)(request, response);
  });
  return { url, requests };
}

const client = (apiUrl: string, mustBePrivate = true, timeoutMs = 2000) =>
  createGithubClient({ repo: REPO, token: TOKEN, mustBePrivate }, { apiUrl, timeoutMs, retryWaitMs: 1 });

async function failure(promise: Promise<unknown>): Promise<GithubError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(GithubError);
  return error as GithubError;
}

test('reads every page, open and closed, and leaves out pull requests', async () => {
  let base = '';
  const { url, requests } = await fakeGithub((request, response) => {
    const second = request.url!.includes('after=abc');
    if (!second) response.setHeader('Link', `<${base}/repositories/1/issues?after=abc>; rel="next", <x>; rel="last"`);
    const page = second
      ? [issue(3, { state: 'closed', body: null, labels: ['plain', { name: 'bug' }, { name: null }] })]
      : [issue(1), issue(2, { pull_request: { url: 'x' } })];
    json(200, page)(request, response);
  });
  base = url;
  const issues = await client(url).listIssues();
  expect(issues.map((i) => i.number)).toEqual([1, 3]);
  expect(issues[1]).toMatchObject({ state: 'closed', body: '', labels: ['plain', 'bug'] });
  expect(requests[1]!.url).toContain(`/repos/${REPO}/issues?state=all`);
  for (const request of requests) expect(request.headers.authorization).toBe(`Bearer ${TOKEN}`);
});

test('with a test copy of the app, a public repo is refused before its issues are read', async () => {
  const { url, requests } = await fakeGithub(json(200, []), { private: false });
  expect((await failure(client(url).listIssues())).kind).toBe('notPrivate');
  expect(requests).toHaveLength(1);
  expect(await client(url, false).listIssues()).toEqual([]); // the live app may use a public one
});

test.each([[{}], [{ private: 'true' }], [null]])('a repo reply that does not say whether it is private is refused: %j', async (repo) => {
  const { url } = await fakeGithub(json(200, []), repo);
  expect((await failure(client(url).listIssues())).kind).toBe('unexpected');
});

test('never sends the token to a next page somewhere else', async () => {
  let reached = false;
  const elsewhere = await startFakeApp((request, response) => {
    reached = true;
    json(200, [])(request, response);
  });
  const { url } = await fakeGithub((request, response) => {
    response.setHeader('Link', `<${elsewhere}/issues>; rel="next"`);
    json(200, [])(request, response);
  });
  expect((await failure(client(url).listIssues())).kind).toBe('unexpected');
  expect(reached).toBe(false);
});

test('stops with an error, not a partial list, when the pages never end', async () => {
  let base = '';
  const { url } = await fakeGithub((request, response) => {
    response.setHeader('Link', `<${base}/more>; rel="next"`);
    json(200, [issue(1)])(request, response);
  });
  base = url;
  expect((await failure(client(url).listIssues())).kind).toBe('tooMany');
});

test.each([
  [401, {}, 'refused'],
  [403, {}, 'forbidden'],
  [403, { 'x-ratelimit-remaining': '0' }, 'limited'],
  [403, { 'retry-after': '60' }, 'limited'],
  [429, {}, 'limited'],
  [404, {}, 'missing'],
  [301, { Location: 'http://127.0.0.1:1/' }, 'redirected'],
  [502, {}, 'server'],
  [422, {}, 'unexpected'],
])('a %i reply with %j is "%s", and the error holds neither the token nor the reply', async (status, headers, kind) => {
  const { url } = await fakeGithub((_request, response) => {
    response.writeHead(status, headers);
    response.end(`private detail ${TOKEN}`);
  });
  const error = await failure(client(url).listIssues());
  expect(error.kind).toBe(kind);
  expect(`${error.message} ${error.stack} ${String(error.cause)}`).not.toMatch(/ttt|private detail/);
});

test('gives up when GitHub never answers', async () => {
  const { url } = await fakeGithub(() => {});
  expect((await failure(client(url, true, 100).listIssues())).kind).toBe('timeout');
});

test.each([[{ issues: [] }], [[{ number: 'one' }]]])('refuses a list of the wrong shape: %j', async (body) => {
  const { url } = await fakeGithub(json(200, body));
  expect((await failure(client(url).listIssues())).kind).toBe('unexpected');
});

const draft = { title: 'Pins move', body: 'On zoom', label: 'from-feedback' };

test('creates an issue in the repo from the settings', async () => {
  const sent: string[] = [];
  const { url } = await fakeGithub(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    sent.push(`${request.method} ${request.url} ${body}`);
    json(201, issue(9, { labels: [{ name: 'from-feedback' }] }))(request, response);
  });
  expect(await client(url).createIssue(draft)).toEqual({ number: 9, labels: ['from-feedback'] });
  expect(sent).toEqual([
    `POST /repos/${REPO}/issues {"title":"Pins move","body":"On zoom","labels":["from-feedback"]}`,
  ]);
});

test('with a test copy of the app, nothing is created in a public repo', async () => {
  const { url, requests } = await fakeGithub(json(201, issue(9)), { private: false });
  expect((await failure(client(url).createIssue(draft))).kind).toBe('notPrivate');
  expect((await failure(client(url).checkIssue(9))).kind).toBe('notPrivate');
  expect(requests.map((r) => r.method)).toEqual(['GET', 'GET']);
});

test('says so, and does not try again, when it is not clear whether the issue was created', async () => {
  const replies: RequestListener[] = [() => {}, json(502, {}), json(201, { odd: true }), (r) => void r.socket.destroy()];
  for (const reply of replies) {
    const { url, requests } = await fakeGithub(reply);
    expect((await failure(client(url, true, 200).createIssue(draft))).kind).toBe('unclear');
    expect(requests.filter((r) => r.method === 'POST')).toHaveLength(1);
  }
});

test('a clear refusal keeps its own reason', async () => {
  const { url } = await fakeGithub(json(403, {}));
  expect((await failure(client(url).createIssue(draft))).kind).toBe('forbidden');
});

test('checks that an issue exists, and a pull request does not count', async () => {
  const check = async (reply: RequestListener) => client((await fakeGithub(reply)).url).checkIssue(9);
  await check(json(200, issue(9)));
  for (const reply of [json(404, {}), json(410, {}), json(200, issue(9, { pull_request: { url: 'x' } }))]) {
    expect((await failure(check(reply))).kind).toBe('noIssue');
  }
  expect((await failure(check(json(401, {})))).kind).toBe('refused');
});
