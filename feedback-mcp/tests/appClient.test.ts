import type { IncomingMessage } from 'node:http';

import { expect, test } from 'vitest';

import { AppError, createAppClient } from '../src/appClient.js';
import { appReport, json, KEY, startFakeApp } from './fakeApp.js';

const client = (appUrl: string, timeoutMs?: number) =>
  createAppClient({ appUrl, feedbackKey: KEY }, { timeoutMs, retryWaitMs: 1 });

async function failure(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

test('sends the key in its own header, and the status', async () => {
  const requests: IncomingMessage[] = [];
  const url = await startFakeApp((request, response) => {
    requests.push(request);
    json(200, [])(request, response);
  });
  await client(url).listReports();
  await client(url).listReports('done');
  expect(requests.map((r) => r.url)).toEqual([
    '/api/feedback-helper/reports',
    '/api/feedback-helper/reports?status=done',
  ]);
  expect(requests[0]?.headers['x-feedback-key']).toBe(KEY);
});

test('drops the names and every other field it does not list', async () => {
  const [report] = await client(await startFakeApp(json(200, [appReport()]))).listReports();
  expect(Object.keys(report!).sort()).toEqual(['created_at', 'id', 'kind', 'message', 'page', 'status']);
});

test('reads one report, without the names', async () => {
  const paths: (string | undefined)[] = [];
  const failed = { method: 'PUT', path: '/api/x', status: 500, code: null, at: 't1', body: 'extra' };
  const url = await startFakeApp((request, response) => {
    paths.push(request.url);
    json(200, appReport({ failed_requests: [failed] }))(request, response);
  });
  const report = await client(url).getReport(7);
  expect(paths).toEqual(['/api/feedback-helper/reports/7']);
  expect(report).toMatchObject({ id: 7, browser: 'Sample browser', record_type: 'npc', screenshot_count: 0 });
  expect(JSON.stringify(report)).not.toMatch(/Secret|names|extra/);
});

test('gives the names by kind, new kinds included, and fails when there are none', async () => {
  const names = { sender: 'Sam', world: null, guild: 'New kind' };
  expect(await client(await startFakeApp(json(200, appReport({ names })))).getReportNames(7)).toEqual({ id: 7, names });
  expect(await client(await startFakeApp(json(200, [appReport({ names })]))).listReportNames()).toEqual([{ id: 7, names }]);
  for (const bad of [undefined, {}, { sender: null }, 'Sam']) {
    const url = await startFakeApp(json(200, appReport({ names: bad })));
    expect((await failure(client(url).getReportNames(7))).kind).toBe('unexpected');
    const list = await startFakeApp(json(200, [appReport(), appReport({ names: bad })]));
    expect((await failure(client(list).listReportNames())).kind).toBe('unexpected');
  }
});

test('marks a report seen with only the issue number', async () => {
  const requests: string[] = [];
  const url = await startFakeApp(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    requests.push(`${request.method} ${request.url} ${request.headers['content-type']} ${body}`);
    json(200, { id: 7, status: 'seen' })(request, response);
  });
  await client(url).markSeen(7, 42);
  expect(requests).toEqual(['POST /api/feedback-helper/reports/7/seen application/json {"issue_number":42}']);
});

test('marking seen is not tried again', async () => {
  let requests = 0;
  const url = await startFakeApp((request, response) => {
    requests++;
    json(503, {})(request, response);
  });
  expect((await failure(client(url).markSeen(7, 42))).kind).toBe('server');
  expect(requests).toBe(1);
});

test.each([
  [404, 'Feedback not found', 'missing'],
  [409, 'This report is archived', 'archived'],
  [409, 'The note on this report is full', 'noteFull'],
])('marking seen: a %i saying %j is "%s"', async (status, detail, kind) => {
  const url = await startFakeApp(json(status, { detail }));
  expect((await failure(client(url).markSeen(7, 42))).kind).toBe(kind);
});

test.each([
  [{ detail: 'Feedback not found' }, 'missing'],
  [{ detail: 'Not Found' }, 'off'],
  ['<html>', 'off'],
  [null, 'off'],
])('a 404 saying %j is "%s"', async (body, kind) => {
  const url = await startFakeApp(json(404, body));
  expect((await failure(client(url).getReport(7))).kind).toBe(kind);
});

test.each([
  [401, 'refused'],
  [404, 'off'],
  [500, 'server'],
  [503, 'server'],
  [429, 'limited'],
  [422, 'unexpected'],
] as const)('a %i reply is "%s", and the error holds neither the key nor the reply', async (status, kind) => {
  const url = await startFakeApp(json(status, { detail: `private detail ${KEY}` }));
  const error = await failure(client(url).listReports());
  expect(error.kind).toBe(kind);
  expect(`${error.message} ${error.stack} ${String(error.cause)}`).not.toMatch(/kkk|private detail/);
});

test('never follows a redirect, so the key goes nowhere else', async () => {
  let reached = false;
  const elsewhere = await startFakeApp((request, response) => {
    reached = true;
    json(200, [])(request, response);
  });
  const url = await startFakeApp((_request, response) => response.writeHead(307, { Location: elsewhere }).end());
  expect((await failure(client(url).listReports())).kind).toBe('redirected');
  expect(reached).toBe(false);
});

test('gives up when the app never answers', async () => {
  const url = await startFakeApp(() => {});
  expect((await failure(client(url, 100).listReports())).kind).toBe('timeout');
});

test('gives up when the reply starts but never finishes', async () => {
  const url = await startFakeApp((_request, response) => {
    response.writeHead(200);
    response.write('[');
  });
  expect((await failure(client(url, 100).listReports())).kind).toBe('timeout');
});

test('says so when nothing is running there', async () => {
  // Port 1 is never used by the app.
  expect((await failure(client('http://127.0.0.1:1').listReports())).kind).toBe('unreachable');
});

test.each([[{ reports: [] }], [[{ id: 'seven' }]]])('refuses a reply of the wrong shape: %j', async (body) => {
  expect((await failure(client(await startFakeApp(json(200, body))).listReports())).kind).toBe('unexpected');
});

test('refuses a reply that is not JSON', async () => {
  const url = await startFakeApp((_request, response) => response.end('<html>'));
  expect((await failure(client(url).listReports())).kind).toBe('unexpected');
});
