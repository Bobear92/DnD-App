// The only code that talks to GitHub, and the only code that uses the token. The repo comes from the settings, never from
// the model. Failures work as in appClient.ts: fixed wording, never GitHub's or Node's own.
import * as z from 'zod';

import { get, KnownError, parseJson, type Reply } from './http.js';
import type { GithubSettings } from './settings.js';

const API_URL = 'https://api.github.com';
const TIMEOUT_MS = 10_000;
const MAX_PAGES = 50; // of 100 issues

const MESSAGES = {
  timeout: 'GitHub did not answer in time. Try again in a minute.',
  unreachable: 'Could not connect to GitHub.',
  refused: 'GitHub refused the token. It may be wrong or expired; a new GITHUB_TOKEN may be needed.',
  forbidden: 'GitHub does not let this token do that. It needs access to the repo, with Issues set to read and write.',
  limited: 'GitHub is limiting requests for now. Try again later.',
  missing: 'GitHub found no such repo. Check GITHUB_REPO, and that the token covers that repo.',
  redirected: 'The repo has moved. Put its new name in GITHUB_REPO.',
  server: 'GitHub had an error of its own. Try again later.',
  unexpected: 'GitHub sent a reply the helper does not understand.',
  tooMany: 'The repo has more issues than the helper can read, so it cannot check them all.',
  notPrivate:
    'The helper is connected to a test copy of the app, so it only works with a private repo. The one in GITHUB_REPO is public.',
} as const;

export type GithubErrorKind = keyof typeof MESSAGES;

export class GithubError extends KnownError {
  override name = 'GithubError';

  constructor(kind: GithubErrorKind) {
    super(kind, MESSAGES[kind]);
  }
}

const repoReply = z.object({ private: z.boolean() });

const listedIssue = z.object({
  number: z.number().int(),
  title: z.string(),
  body: z.string().nullish(),
  state: z.string(),
  created_at: z.string(),
  labels: z.array(z.union([z.string(), z.object({ name: z.string().nullish() })])),
  pull_request: z.unknown().optional(), // only on pull requests
});

export interface Issue {
  number: number;
  title: string;
  body: string;
  state: string;
  created_at: string;
  labels: string[];
}

export interface GithubClient {
  readonly repo: string;
  /** Every issue, open and closed, oldest first, without pull requests. All of them or an error, never a part. */
  listIssues(): Promise<Issue[]>;
}

function errorKindFor({ status, headers }: Reply): GithubErrorKind | null {
  if (status >= 200 && status < 300) return null;
  if (status >= 300 && status < 400) return 'redirected';
  if (status === 401) return 'refused';
  if (status === 429) return 'limited';
  if (status === 403) {
    const limited = headers.get('x-ratelimit-remaining') === '0' || headers.has('retry-after');
    return limited ? 'limited' : 'forbidden';
  }
  if (status === 404) return 'missing';
  if (status >= 500) return 'server';
  return 'unexpected';
}

export function createGithubClient(
  { repo, token, mustBePrivate }: GithubSettings,
  { apiUrl = API_URL, timeoutMs = TIMEOUT_MS } = {},
): GithubClient {
  async function read(url: string): Promise<{ body: unknown; headers: Headers }> {
    const reply = await get(
      url,
      {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'feedback-mcp',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      timeoutMs,
    );
    if (typeof reply === 'string') throw new GithubError(reply);
    const kind = errorKindFor(reply);
    if (kind) throw new GithubError(kind);
    return { body: parseJson(reply.text), headers: reply.headers };
  }

  /** Asked every time, because a repo can be made public while the helper is running. */
  async function checkRepo(): Promise<void> {
    if (!mustBePrivate) return;
    const result = repoReply.safeParse((await read(`${apiUrl}/repos/${repo}`)).body);
    if (!result.success) throw new GithubError('unexpected');
    if (!result.data.private) throw new GithubError('notPrivate');
  }

  /** GitHub gives the next page's address in the Link header. It must be GitHub's own: the token goes with it. */
  function nextPage(headers: Headers): string | null {
    const next = /<([^>]*)>;\s*rel="next"/.exec(headers.get('link') ?? '')?.[1];
    if (next === undefined) return null;
    if (!URL.canParse(next) || new URL(next).origin !== new URL(apiUrl).origin) throw new GithubError('unexpected');
    return next;
  }

  return {
    repo,
    async listIssues() {
      await checkRepo();
      const issues: Issue[] = [];
      // Oldest first, so an issue created while we read lands at the end instead of shifting every page.
      let url: string | null = `${apiUrl}/repos/${repo}/issues?state=all&sort=created&direction=asc&per_page=100`;
      for (let page = 1; url; page++) {
        if (page > MAX_PAGES) throw new GithubError('tooMany');
        const { body, headers } = await read(url);
        const result = z.array(listedIssue).safeParse(body);
        if (!result.success) throw new GithubError('unexpected');
        for (const { number, title, body: text, state, created_at, labels, pull_request } of result.data) {
          if (pull_request) continue;
          const names = labels.map((label) => (typeof label === 'string' ? label : label.name));
          issues.push({
            number,
            title,
            body: text ?? '',
            state,
            created_at,
            labels: names.filter((name) => typeof name === 'string'),
          });
        }
        url = nextPage(headers);
      }
      return issues;
    },
  };
}
