// The program Claude Code starts. It reads MCP messages on standard input and answers on standard output.
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { createAppClient } from './appClient.js';
import { log } from './log.js';
import { createServer } from './server.js';
import { readSettings, SettingsError } from './settings.js';

try {
  const settings = readSettings(process.env);
  const app = createAppClient(settings);
  serveStdio(() => createServer(app));
  log(`ready, using ${settings.appUrl}`);
} catch (error) {
  log(error instanceof SettingsError ? `cannot start: ${error.message}` : 'cannot start: unexpected error');
  process.exitCode = 1;
}
