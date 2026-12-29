import type { IncomingMessage } from 'node:http';

import { expect, test } from 'vitest';

import { AppError, createAppClient } from '../src/appClient.js';
import { appReport, json, KEY, startFakeApp } from './fakeApp.js';

const client = (appUrl: string, timeoutMs?: number) => createAppClient({ appUrl, feedbackKey: KEY }, timeoutMs);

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

test.each([
  [401, 'refused'],
  [404, 'off'],
  [500, 'server'],
  [503, 'server'],
  [429, 'unexpected'],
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
