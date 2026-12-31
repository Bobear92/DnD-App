import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';

import type { GithubClient, Issue } from './githubClient.js';
import { linkedReports, withoutReportLinks } from './reportLinks.js';
import { toolResult } from './toolResult.js';
import { UNTRUSTED_ISSUE_NOTE, untrustedBlock } from './untrusted.js';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 30;
const MAX_BODY = 500;

const inputSchema = z.object({
  words: z
    .array(z.string().min(1).max(50))
    .min(1)
    .max(20)
    .describe('Words an issue about this might use, such as ["map", "pin", "marker", "zoom"]. Any one is enough to match.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_LIMIT)
    .default(DEFAULT_LIMIT)
    .describe(`The most issues to return, best match first (1-${MAX_LIMIT}).`),
});

const splitWords = (text: string): string[] => text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** "zoom" finds "zooming". A word of one or two letters has to match exactly, or "a" would find everything. */
const matches = (wanted: string, found: string) => (wanted.length > 2 ? found.startsWith(wanted) : found === wanted);

/** Issues with any of the words, the most words first, then the most words in the title, then the newest. */
export function rankIssues(issues: Issue[], words: string[]): Issue[] {
  const wanted = [...new Set(words.flatMap(splitWords))];
  return issues
    .map((issue) => {
      const title = splitWords(issue.title);
      const all = [...title, ...splitWords(withoutReportLinks(issue.body))];
      const count = (found: string[]) => wanted.filter((w) => found.some((f) => matches(w, f))).length;
      return { issue, inAll: count(all), inTitle: count(title) };
    })
    .filter(({ inAll }) => inAll > 0)
    .sort((a, b) => b.inAll - a.inAll || b.inTitle - a.inTitle || b.issue.number - a.issue.number)
    .map(({ issue }) => issue);
}

function describeIssue({ number, title, state, created_at, labels, body: raw }: Issue, repo: string): string {
  const body = withoutReportLinks(raw);
  const cut = body.length > MAX_BODY;
  const fields = {
    number,
    state,
    title,
    labels,
    created_at,
    url: `https://github.com/${repo}/issues/${number}`,
    feedback_reports: linkedReports(raw),
    body: cut ? body.slice(0, MAX_BODY) : body,
    ...(cut && { body_cut: `first ${MAX_BODY} of ${body.length} characters` }),
  };
  return untrustedBlock(JSON.stringify(fields, null, 2), 'issue');
}

export function describeMatches(issues: Issue[], words: string[], limit: number, repo: string): string {
  if (issues.length === 0) return 'The repo has no issues yet, open or closed.';
  const found = rankIssues(issues, words);
  const checked =
    issues.length === 1 ? 'Checked the only issue in the repo.' : `Checked all ${issues.length} issues, open and closed.`;
  if (found.length === 0) return `${checked} None contain these words. Other words for the same thing might.`;
  const shown = found.slice(0, limit);
  const summary =
    shown.length < found.length
      ? `${checked} Showing the best ${shown.length} of ${found.length} matches.`
      : `${checked} ${found.length} matched, best first.`;
  return [summary, ...shown.map((issue) => describeIssue(issue, repo))].join('\n\n');
}

export function registerFindIssues(server: McpServer, github: GithubClient): void {
  server.registerTool(
    'find_issues',
    {
      title: 'Find GitHub issues',
      description:
        "Find issues in the app's GitHub repo that may already cover a feedback report. Looks for your words in the " +
        'title and text of every issue, open and closed, whatever its label. Use it before suggesting a new issue, and ' +
        'include synonyms: it matches words, not meaning, so read the results and judge whether they are the same ' +
        `problem. A closed match may mean the problem is fixed or has come back. ${UNTRUSTED_ISSUE_NOTE}`,
      inputSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ words, limit }) =>
      toolResult('find_issues', async () => describeMatches(await github.listIssues(), words, limit, github.repo)),
  );
}
