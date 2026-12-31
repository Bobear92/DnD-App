import { expect, test } from 'vitest';

import { LIVE_APP_URL, readSettings } from '../src/settings.js';
import { KEY, TOKEN } from './fakeApp.js';

const read = (APP_URL?: string, APP_FEEDBACK_KEY: string | undefined = KEY) =>
  readSettings({ APP_URL, APP_FEEDBACK_KEY });

test.each([
  ['http://localhost:8051', 'http://localhost:8051'],
  ['http://localhost:8051/', 'http://localhost:8051'],
  [' http://127.0.0.1:8051 ', 'http://127.0.0.1:8051'],
  [LIVE_APP_URL, LIVE_APP_URL],
])('accepts %s', (given, used) => {
  expect(read(given)).toEqual({ appUrl: used, feedbackKey: KEY, github: undefined });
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

const readGithub = (GITHUB_REPO?: string, GITHUB_TOKEN?: string, APP_URL = 'http://localhost:8051') =>
  readSettings({ APP_URL, APP_FEEDBACK_KEY: KEY, GITHUB_REPO, GITHUB_TOKEN }).github;

test('GitHub is off when both settings are blank', () => {
  expect(readGithub()).toBeUndefined();
  expect(readGithub('', ' ')).toBeUndefined();
});

test('with a test copy the repo must be private; with the live site it need not be', () => {
  expect(readGithub('someone/practice.repo', TOKEN)).toEqual({ repo: 'someone/practice.repo', token: TOKEN, mustBePrivate: true });
  expect(readGithub('someone/practice', TOKEN, LIVE_APP_URL)?.mustBePrivate).toBe(false);
});

test('one GitHub setting without the other is refused', () => {
  expect(() => readGithub('someone/practice')).toThrow('GITHUB_TOKEN is blank');
  expect(() => readGithub('', TOKEN)).toThrow('GITHUB_REPO is blank');
});

test.each(['practice', 'https://github.com/a/b', 'a/b/c', 'a/..', '../b', 'a/b?x=1', 'a/b#c', 'a b/c', TOKEN])(
  'refuses the repo %j without repeating it',
  (repo) => {
    expect(() => readGithub(repo, TOKEN)).toThrow(/^GITHUB_REPO must look like owner\/name$/);
  },
);

test.each(['ghp_abcdefghijklmnopqrstuvwxyz0123456789', `${TOKEN} x`, `"${TOKEN}"`, 'nonsense'])(
  'refuses a token of another kind without repeating it',
  (token) => {
    expect(() => readGithub('a/b', token)).toThrow(/^GITHUB_TOKEN must be a fine-grained token, which starts with github_pat_$/);
  },
);
