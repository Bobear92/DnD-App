// The program Claude Code starts. It reads MCP messages on standard input and answers on standard output.
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { createAppClient } from './appClient.js';
import { createIssueCreator } from './createIssue.js';
import { createGithubClient } from './githubClient.js';
import { log } from './log.js';
import { createServer } from './server.js';
import { readSettings, SettingsError } from './settings.js';

try {
  const settings = readSettings(process.env);
  const app = createAppClient(settings);
  const client = settings.github && createGithubClient(settings.github);
  const github = client && { client, createIssue: createIssueCreator(app, client) };
  serveStdio(() => createServer(app, github));
  log(`ready, using ${settings.appUrl}, GitHub ${github ? 'on' : 'off'}`);
} catch (error) {
  log(error instanceof SettingsError ? `cannot start: ${error.message}` : 'cannot start: unexpected error');
  process.exitCode = 1;
}
