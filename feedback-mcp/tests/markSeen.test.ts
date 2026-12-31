import { expect, onTestFinished, test, vi } from 'vitest';

import { AppError } from '../src/appClient.js';
import { GithubError } from '../src/githubClient.js';
import { connectTo } from './connect.js';

async function connect(checkIssue: () => Promise<void> = async () => {}) {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const markSeen = vi.fn(async (_id: number, _issue: number) => {});
  const { call } = await connectTo({ markSeen }, { checkIssue });
  return { markSeen, mark: (report_ids: unknown, issue_number: unknown = 42) => call('mark_seen', { report_ids, issue_number }) };
}

test('marks each report with the issue number', async () => {
  const { mark, markSeen } = await connect();
  expect(await mark([1, 2])).toEqual({ text: 'Marked seen, with issue #42 in the note: 1, 2.', isError: false });
  expect(markSeen.mock.calls).toEqual([[1, 42], [2, 42]]);
});

test('changes nothing when the issue does not exist', async () => {
  const { mark, markSeen } = await connect(async () => {
    throw new GithubError('noIssue');
  });
  expect(await mark([1])).toMatchObject({ isError: true, text: expect.stringContaining('no issue with that number') });
  expect(markSeen).not.toHaveBeenCalled();
});

test('a problem with one report does not stop the others, and is named', async () => {
  const { mark, markSeen } = await connect();
  markSeen.mockRejectedValueOnce(new AppError('archived'));
  const { text, isError } = await mark([1, 2]);
  expect(isError).toBe(true);
  expect(text).toContain('in the note: 2.');
  expect(text).toContain('Report 1: That report is archived');
});

test('a problem with the app stops, and says which were not tried', async () => {
  const { mark, markSeen } = await connect();
  markSeen.mockResolvedValueOnce().mockRejectedValueOnce(new AppError('refused'));
  const { text } = await mark([1, 2, 3, 4]);
  expect(text).toContain('in the note: 1.');
  expect(text).toContain('Not tried: 3, 4.');
  expect(markSeen).toHaveBeenCalledTimes(2);
});

test.each([[[], 42], [[1, 1], 42], [[1], 0], [[1], '42']])('refuses %j and %j', async (ids, issue) => {
  const { mark, markSeen } = await connect();
  expect((await mark(ids, issue)).isError).toBe(true);
  expect(markSeen).not.toHaveBeenCalled();
});
