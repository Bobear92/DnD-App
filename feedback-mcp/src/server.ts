import { McpServer } from '@modelcontextprotocol/server';

import type { AppClient } from './appClient.js';
import { registerCreateIssue, type CreateIssue } from './createIssue.js';
import { registerFindIssues } from './findIssues.js';
import { registerGetFeedback } from './getFeedback.js';
import type { GithubClient } from './githubClient.js';
import { registerListFeedback } from './listFeedback.js';
import { registerMarkSeen } from './markSeen.js';

/** Without GitHub, the tools that use it are not there at all. */
export function createServer(app: AppClient, github?: { client: GithubClient; createIssue: CreateIssue }): McpServer {
  const server = new McpServer({ name: 'feedback-mcp', version: '0.1.0' });
  registerListFeedback(server, app);
  registerGetFeedback(server, app);
  if (github) {
    registerFindIssues(server, github.client);
    registerCreateIssue(server, github.createIssue);
    registerMarkSeen(server, app, github.client);
  }
  return server;
}
