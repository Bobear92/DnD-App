import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';

import { AppError, REPORT_STATUSES, type AppClient, type ListedReport } from './appClient.js';
import { log } from './log.js';
import { UNTRUSTED_NOTE, untrustedBlock } from './untrusted.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const MAX_MESSAGE = 1000; // the app allows 5,000; a full list of those would crowd out the conversation

const inputSchema = z.object({
  status: z
    .enum(REPORT_STATUSES)
    .optional()
    .describe('new = not looked at yet, seen = looked at, done = archived. Leave out for new and seen together.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_LIMIT)
    .default(DEFAULT_LIMIT)
    .describe(`The most reports to return, newest first (1-${MAX_LIMIT}).`),
});

function describeReport(report: ListedReport): string {
  const cut = report.message.length > MAX_MESSAGE;
  // Every field is named here, so one added to the app can't reach the model by accident.
  const fields = {
    id: report.id,
    kind: report.kind,
    status: report.status,
    created_at: report.created_at,
    page: report.page,
    message: cut ? report.message.slice(0, MAX_MESSAGE) : report.message,
    ...(cut && { message_cut: `first ${MAX_MESSAGE} of ${report.message.length} characters` }),
  };
  return untrustedBlock(JSON.stringify(fields, null, 2));
}

export function describeReports(reports: ListedReport[], limit: number): string {
  if (reports.length === 0) return 'No reports match.';
  const shown = reports.slice(0, limit);
  const summary =
    shown.length < reports.length
      ? `Showing the newest ${shown.length} of ${reports.length} reports.`
      : `${reports.length} report${reports.length === 1 ? '' : 's'}, newest first.`;
  return [summary, ...shown.map(describeReport)].join('\n\n');
}

export function registerListFeedback(server: McpServer, app: AppClient): void {
  server.registerTool(
    'list_feedback',
    {
      title: 'List feedback',
      description:
        "List bug reports and suggestions sent from the D&D app's Feedback button, newest first. Each has its id, " +
        'kind (bug or suggestion), status, date, page address and message. Long messages are cut and marked. ' +
        UNTRUSTED_NOTE,
      inputSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ status, limit }) => {
      try {
        return { content: [{ type: 'text', text: describeReports(await app.listReports(status), limit) }] };
      } catch (error) {
        const known = error instanceof AppError;
        // Only our own wording goes out: the text of any other error is not ours to vouch for.
        log(`list_feedback failed: ${known ? error.kind : 'unexpected error'}`);
        const text = known ? error.message : 'The helper hit an unexpected problem.';
        return { content: [{ type: 'text', text }], isError: true };
      }
    },
  );
}
