import { expect, test } from 'vitest';

import { LIVE_APP_URL, readSettings } from '../src/settings.js';
import { KEY } from './fakeApp.js';

const read = (APP_URL?: string, APP_FEEDBACK_KEY: string | undefined = KEY) =>
  readSettings({ APP_URL, APP_FEEDBACK_KEY });

test.each([
  ['http://localhost:8051', 'http://localhost:8051'],
  ['http://localhost:8051/', 'http://localhost:8051'],
  [' http://127.0.0.1:8051 ', 'http://127.0.0.1:8051'],
  [LIVE_APP_URL, LIVE_APP_URL],
])('accepts %s', (given, used) => {
  expect(read(given)).toEqual({ appUrl: used, feedbackKey: KEY });
});

test.each([
  'http://api.calledtothefire.com', // live, but not encrypted
  'https://api.calledtothefire.com:8443',
  'https://api.calledtothefire.com.evil.example',
  'https://api.calledtothefire.com@evil.example',
  'http://localhost@evil.example',
  'http://localhost.evil.example',
  'https://calledtothefire.com',
  'https://localhost:8051',
  'http://192.0.2.1:8051',
  'http://user:pass@localhost:8051',
  'http://localhost:8051/other',
  'http://localhost:8051/?a=1',
  'ftp://localhost',
  'localhost:8051',
  'nonsense',
])('refuses %s', (url) => {
  expect(() => read(url)).toThrow(/^APP_URL must be/);
});

test('a blank setting is named', () => {
  expect(() => read(undefined)).toThrow('APP_URL is blank');
  expect(() => read('http://localhost:8051', ' ')).toThrow('APP_FEEDBACK_KEY is blank');
});

test('a badly formed value is never repeated in the error', () => {
  const pasted = `${KEY} and more`;
  for (const attempt of [() => read('http://localhost:8051', pasted), () => read(pasted)]) {
    expect(attempt).toThrow();
    expect(attempt).not.toThrow(/kkk/);
  }
});
