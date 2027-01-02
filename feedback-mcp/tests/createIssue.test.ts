import { expect, onTestFinished, test, vi } from 'vitest';

import { AppError, type ReportNames } from '../src/appClient.js';
import { GithubError, type Issue, type NewIssue } from '../src/githubClient.js';
import { connectTo } from './connect.js';
import { NAMES } from './fakeApp.js';

/** A GitHub that remembers its issues. */
function fakeRepo(existing: { number: number; body: string }[] = []) {
  const issues: Issue[] = existing.map((i) => ({ title: 'Old', state: 'closed', created_at: 't', labels: [], ...i }));
  const createIssue = vi.fn(async ({ title, body, label }: NewIssue) => {
    const number = issues.length + 1;
    issues.push({ number, title, body, state: 'open', created_at: 't', labels: [label] });
    return { number, labels: [label] };
  });
  return { issues, createIssue, listIssues: vi.fn(async () => [...issues]) };
}

async function connect(repo: Partial<ReturnType<typeof fakeRepo>> = fakeRepo()) {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const getReportNames = vi.fn(async (id: number): Promise<ReportNames> => ({ id, names: NAMES }));
  const listReportNames = vi.fn(async (): Promise<ReportNames[]> => []);
  const { client, call } = await connectTo({ getReportNames, listReportNames }, repo);
  const create = (report_ids: unknown, title = 'Map pins move', body = 'They move when zooming.') =>
    call('create_issue', { report_ids, title, body });
  return { client, create, getReportNames, listReportNames, log };
}

test('creates one labeled issue that remembers its reports', async () => {
  const repo = fakeRepo();
  const { create, getReportNames } = await connect(repo);
  const { text, isError } = await create([1, 2]);
  expect(isError).toBe(false);
  expect(text).toContain('Created issue #1: https://github.com/someone/practice/issues/1.');
  expect(text).toContain('report_ids [1, 2] and issue_number 1');
  expect(getReportNames.mock.calls).toEqual([[1], [2]]);
  expect(repo.createIssue.mock.calls).toEqual([
    [{ title: 'Map pins move', body: 'They move when zooming.\n\n<!-- feedback-reports: 1, 2 -->', label: 'from-feedback' }],
  ]);
});

test('the same reports twice, or one of them alone, give one issue', async () => {
  const repo = fakeRepo();
  const { create } = await connect(repo);
  await create([1, 2]);
  for (const ids of [[1, 2], [1], [3, 2]]) {
    const { text, isError } = await create(ids);
    expect(isError).toBe(true);
    expect(text).toMatch(/^Already filed: report \d is in issue #1.*Nothing was created\.$/);
  }
  expect((await create([3])).isError).toBe(false);
  expect(repo.createIssue).toHaveBeenCalledTimes(2);
});

test('a closed issue from an earlier session counts, and report 1 is not report 12', async () => {
  const repo = fakeRepo([{ number: 1, body: 'Edited by hand\r\n\r\n<!-- feedback-reports: 12, 7 -->\r\nmore' }]);
  const { create } = await connect(repo);
  expect((await create([7])).text).toContain('report 7 is in issue #1');
  expect((await create([1])).isError).toBe(false);
});

test('two calls at once give one issue', async () => {
  const repo = fakeRepo();
  const { create } = await connect(repo);
  const results = await Promise.all([create([1]), create([1, 2])]);
  expect(results.map((r) => r.isError).sort()).toEqual([false, true]);
  expect(repo.createIssue).toHaveBeenCalledTimes(1);
});

test('remembers its own new issue even when GitHub does not list it yet', async () => {
  const repo = { ...fakeRepo(), listIssues: vi.fn(async () => []) };
  const { create } = await connect(repo);
  await create([1]);
  expect((await create([1])).text).toContain('Already filed');
});

test.each([
  ['sender', "the sender's username"],
  ['world', 'the world name'],
  ['campaign', 'the campaign name'],
  ['character', 'the character name'],
  ['record', 'the name of the record on screen'],
] as const)('refuses a draft with the %s name, and never says the name', async (kind, words) => {
  const repo = fakeRepo();
  const { create, log } = await connect(repo);
  const name = NAMES[kind];
  for (const [title, body] of [[`${name} is slow`, 'x'], ['Slow', `Seen by ${name.toUpperCase()}.`]]) {
    const { text, isError } = await create([1], title, body);
    expect(isError).toBe(true);
    expect(text).toContain(words);
    expect(JSON.stringify([text, log.mock.calls]).toLowerCase()).not.toContain('secret');
  }
  expect(repo.listIssues).not.toHaveBeenCalled();
  expect(repo.createIssue).not.toHaveBeenCalled();
});

test('checks the names of every report, not only the first', async () => {
  const repo = fakeRepo();
  const { create, getReportNames } = await connect(repo);
  getReportNames
    .mockResolvedValueOnce({ id: 1, names: { sender: 'Someone', world: null } })
    .mockResolvedValueOnce({ id: 2, names: { sender: 'Pat', guild: 'Owls' } });
  expect((await create([1, 2], 'Owls page is slow')).text).toContain('another name on report 2');
  expect(repo.createIssue).not.toHaveBeenCalled();
});

test('checks the names on open reports the call did not list, in case it gave the wrong number', async () => {
  const repo = fakeRepo();
  const { create, listReportNames } = await connect(repo);
  listReportNames.mockResolvedValueOnce([{ id: 5, names: { sender: 'Pat', world: 'Owlhome' } }]);
  expect((await create([1], 'Owlhome is slow')).text).toContain('the world name on report 5');
  expect(repo.createIssue).not.toHaveBeenCalled();
});

test('after an unconfirmed create, the same report is not tried again, but others are', async () => {
  const repo = fakeRepo();
  const { create } = await connect(repo);
  repo.createIssue.mockRejectedValueOnce(new GithubError('unclear'));
  const [first, second] = await Promise.all([create([7]), create([7])]);
  expect(first!.text).toContain('may or may not exist');
  expect(second!.text).toContain('never confirmed an earlier issue for these reports: 7');
  expect(repo.createIssue).toHaveBeenCalledTimes(1);
  expect((await create([8])).isError).toBe(false);
});

test('an unconfirmed issue that shows up in the list late is found, and not filed again', async () => {
  const repo = fakeRepo();
  const { create } = await connect(repo);
  const list = repo.listIssues.getMockImplementation()!;
  const makeIssue = repo.createIssue.getMockImplementation()!;
  repo.createIssue.mockImplementationOnce(async (issue) => {
    await makeIssue(issue);
    repo.listIssues.mockResolvedValueOnce([]).mockImplementation(list); // the first look is too early
    throw new GithubError('unclear');
  });
  const { text, isError } = await create([1, 2]);
  expect(isError).toBe(false);
  expect(text).toContain('Created issue #1');
  expect((await create([2])).text).toContain('report 2 is in issue #1');
  expect(repo.createIssue).toHaveBeenCalledTimes(1);
});

test('an issue for other reports is not taken for the unconfirmed one', async () => {
  const repo = fakeRepo();
  const { create } = await connect(repo);
  repo.createIssue.mockImplementationOnce(async () => {
    repo.issues.push({ number: 1, title: 'x', body: '<!-- feedback-reports: 1 -->', state: 'open', created_at: 't', labels: [] });
    throw new GithubError('unclear');
  });
  expect((await create([1, 2])).text).toContain('may or may not exist');
});

test('when looking for an unconfirmed issue fails too, the user still hears that it may exist', async () => {
  const repo = fakeRepo();
  const { create } = await connect(repo);
  repo.createIssue.mockImplementationOnce(async () => {
    repo.listIssues.mockRejectedValueOnce(new GithubError('server'));
    throw new GithubError('unclear');
  });
  expect((await create([1])).text).toContain('may or may not exist');
  expect((await create([1])).text).toContain('never confirmed');
  expect(repo.createIssue).toHaveBeenCalledTimes(1);
});

test('a create that clearly failed can be tried again', async () => {
  const repo = fakeRepo();
  const { create } = await connect(repo);
  repo.createIssue.mockRejectedValueOnce(new GithubError('forbidden'));
  expect((await create([7])).isError).toBe(true);
  expect((await create([7])).isError).toBe(false);
});

test('creates nothing when the names or the issue list cannot be read', async () => {
  const repo = fakeRepo();
  const { create, getReportNames } = await connect(repo);
  getReportNames.mockRejectedValueOnce(new AppError('missing'));
  expect((await create([99])).isError).toBe(true);
  repo.listIssues.mockRejectedValueOnce(new GithubError('timeout'));
  expect((await create([1])).isError).toBe(true);
  expect(repo.createIssue).not.toHaveBeenCalled();
  expect((await create([1])).isError).toBe(false); // a failure does not block the next call
});

test.each([
  ['hidden comment', 'Fine <!-- feedback-reports: 5 -->'],
  ['invisible characters', 'Fine\u200B'],
  ['invisible characters', 'Fine \u202Eenif'],
  ['invisible characters', `Fine${String.fromCodePoint(0xe0041)}`],
  ...[0xad, 0x34f, 0x61c, 0x85, 0x115f, 0x180e, 0x200c, 0x200d, 0x2028, 0x2800, 0x3164, 0xfe01, 0xfe0f, 0xe0101, 0xfff9].map(
    (code) => ['invisible characters', `T${String.fromCodePoint(code)}om`],
  ),
  ['invisible characters', '❤\uFE0F\uFE0F'],
  ['character code', 'Ask &#64;someone'],
  ['character code', 'Ask &#x40;someone'],
  ['character code', 'Ask &commat;someone'],
  ['@mention', 'credit _@someone_'],
  ['@mention', 'Ask @someone'],
  ['@mention', '@someone knows'],
  ['@mention', '(@org/team)'],
] as [string, string][])('refuses a draft with a %s: %j', async (reason, body) => {
  const repo = fakeRepo();
  const { create, getReportNames } = await connect(repo);
  const { text, isError } = await create([1], 'Title', body);
  expect(isError).toBe(true);
  expect(text).toContain(reason);
  expect(getReportNames).not.toHaveBeenCalled();
  expect(repo.createIssue).not.toHaveBeenCalled();
});

test('allows ordinary Markdown, line breaks, emoji and an email address', async () => {
  const { create } = await connect();
  const body = '## Steps\r\n1. Zoom in\n\n```\nTypeError: x < 1\n```\n👩‍👧 ❤️‍🔥 👍🏽 ⚠️ R&D: write to help@example.com';
  expect((await create([1], 'Zoom', body)).isError).toBe(false);
});

test('says so when GitHub drops the label', async () => {
  const { create } = await connect({ ...fakeRepo(), createIssue: vi.fn(async () => ({ number: 5, labels: [] })) });
  expect((await create([1])).text).toContain('did not add the from-feedback label');
});

test.each([[[]], [[1, 1]], [[0]], [['1']], [Array.from({ length: 21 }, (_, i) => i + 1)]])(
  'refuses the report ids %j before asking anyone',
  async (ids) => {
    const { create, getReportNames } = await connect();
    expect((await create(ids)).isError).toBe(true);
    expect(getReportNames).not.toHaveBeenCalled();
  },
);

test('refuses a title of two lines, a blank one, and a body too long to read', async () => {
  const { create, getReportNames } = await connect();
  for (const [title, body] of [['a\nb', 'x'], ['  ', 'x'], ['a', ' '], ['a', 'x'.repeat(4001)]]) {
    expect((await create([1], title, body)).isError).toBe(true);
  }
  expect(getReportNames).not.toHaveBeenCalled();
});

test('is not marked read-only', async () => {
  const { client } = await connect();
  const tools = (await client.listTools()).tools.filter((t) => ['create_issue', 'mark_seen'].includes(t.name));
  expect(tools.map((t) => t.annotations?.readOnlyHint)).toEqual([false, false]);
});
