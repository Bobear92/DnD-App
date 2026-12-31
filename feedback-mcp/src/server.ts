import { McpServer } from '@modelcontextprotocol/server';

import type { AppClient } from './appClient.js';
import { registerFindIssues } from './findIssues.js';
import { registerGetFeedback } from './getFeedback.js';
import type { GithubClient } from './githubClient.js';
import { registerListFeedback } from './listFeedback.js';

/** Without a GitHub client, the GitHub tools are not there at all. */
export function createServer(app: AppClient, github?: GithubClient): McpServer {
  const server = new McpServer({ name: 'feedback-mcp', version: '0.1.0' });
  registerListFeedback(server, app);
  registerGetFeedback(server, app);
  if (github) registerFindIssues(server, github);
  return server;
}
