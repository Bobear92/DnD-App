import { McpServer } from '@modelcontextprotocol/server';

import type { AppClient } from './appClient.js';
import { registerListFeedback } from './listFeedback.js';

export function createServer(app: AppClient): McpServer {
  const server = new McpServer({ name: 'feedback-mcp', version: '0.1.0' });
  registerListFeedback(server, app);
  return server;
}
