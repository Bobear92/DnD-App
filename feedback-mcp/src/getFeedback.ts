import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';

import type { AppClient, FullReport } from './appClient.js';
import { toolResult } from './toolResult.js';
import { UNTRUSTED_NOTE, untrustedBlock } from './untrusted.js';

const MAX_ID = 2 ** 31 - 1; // the app's id type

const inputSchema = z.object({
  id: z.number().int().min(1).max(MAX_ID).describe('The report id, from list_feedback.'),
});

export function describeFullReport(report: FullReport): string {
  // Every field is named here, so one added to the app can't reach the model by accident.
  const fields = {
    id: report.id,
    kind: report.kind,
    status: report.status,
    created_at: report.created_at,
    page: report.page,
    record_type: report.record_type,
    app_version: report.app_version,
    screen_size: report.screen_size,
    window_size: report.window_size,
    browser: report.browser,
    failed_requests: report.failed_requests.map(({ method, path, status, code, at }) => ({
      method,
      path,
      status,
      code,
      at,
    })),
    script_errors: report.script_errors.map(({ source, message, where, at }) => ({ source, message, where, at })),
    screenshot_count: report.screenshot_count,
    message: report.message,
  };
  return untrustedBlock(JSON.stringify(fields, null, 2));
}

export function registerGetFeedback(server: McpServer, app: AppClient): void {
  server.registerTool(
    'get_feedback',
    {
      title: 'Read one feedback report',
      description:
        "Read one report from the D&D app's Feedback button in full: the whole message, the page address, the type of " +
        'record on screen, recent failed requests and script errors, the browser and screen, and how many screenshots ' +
        'there are (the pictures themselves are only in the app). Use it when list_feedback cut the message, or when ' +
        `the errors or browser could explain a bug. ${UNTRUSTED_NOTE}`,
      inputSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ id }) => toolResult('get_feedback', async () => describeFullReport(await app.getReport(id))),
  );
}
