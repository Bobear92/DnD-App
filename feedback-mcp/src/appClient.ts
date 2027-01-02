// The only code that talks to the app, and the only code that uses the key.
//
// Every failure becomes an AppError with fixed wording, because an error's text goes to the model. Reads are tried again after
// a failure that may pass (retry.ts); marking a report seen is not.
import * as z from 'zod';

import { KnownError, parseJson, send } from './http.js';
import { RETRY_WAIT_MS, sendRead, waitAdvice } from './retry.js';
import type { Settings } from './settings.js';

const TIMEOUT_MS = 10_000;

export const REPORT_STATUSES = ['new', 'seen', 'done'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

const MESSAGES = {
  timeout: 'The app did not answer in time. It may be starting up; try again in a minute.',
  unreachable: 'Could not connect to the app. Check that it is running and that APP_URL is right.',
  refused: 'The app refused the feedback key. It may be wrong or expired; a new one may be needed.',
  off: "The app's feedback helper routes are off. FEEDBACK_KEY_HASH and FEEDBACK_KEY_EXPIRES may not be set there.",
  missing: 'There is no feedback report with that id. It may have been deleted.',
  archived: 'That report is archived, so it was not changed.',
  noteFull: 'The note on that report is full, so it was not changed.',
  redirected: 'The app sent the request to another address. The helper does not follow it, to protect the key.',
  limited: 'The app is limiting requests for now. Try again later.',
  server: 'The app had an error of its own. Try again later.',
  unexpected: 'The app sent a reply the helper does not understand. The two may be different versions.',
} as const;

export type AppErrorKind = keyof typeof MESSAGES;

export class AppError extends KnownError {
  override name = 'AppError';

  constructor(kind: AppErrorKind, headers?: Headers) {
    super(kind, MESSAGES[kind] + waitAdvice(headers));
  }
}

// The app also sends the names on each report. Zod drops every field not listed here, so they go no further.
const listedReport = z.object({
  id: z.number().int(),
  kind: z.string(),
  message: z.string(),
  status: z.string(),
  created_at: z.string().nullable(),
  page: z.string().nullable(),
});
export type ListedReport = z.infer<typeof listedReport>;

const optionalText = z.string().nullable();
const fullReport = listedReport.extend({
  app_version: optionalText,
  screen_size: optionalText,
  window_size: optionalText,
  browser: optionalText,
  failed_requests: z.array(
    z.object({
      method: optionalText,
      path: optionalText,
      status: z.number().int().nullable(),
      code: optionalText,
      at: optionalText,
    }),
  ),
  script_errors: z.array(
    z.object({ source: optionalText, message: optionalText, where: optionalText, at: optionalText }),
  ),
  record_type: optionalText,
  screenshot_count: z.number().int(),
});
export type FullReport = z.infer<typeof fullReport>;

// Any kind of name, so one the app adds later is checked too. No names at all is an error, not a pass.
const reportNames = z.object({
  id: z.number().int(),
  names: z.object({ sender: z.string() }).catchall(z.string().nullable()),
});
export type ReportNames = z.infer<typeof reportNames>;

export interface AppClient {
  /** Newest first. With no status: everything except `done`. */
  listReports(status?: ReportStatus): Promise<ListedReport[]>;
  getReport(id: number): Promise<FullReport>;
  /** The names stored on a report, by kind. ONLY for the privacy check: they must never be shown to the model. */
  getReportNames(id: number): Promise<ReportNames>;
  /** The same for every report that is not archived. */
  listReportNames(): Promise<ReportNames[]>;
  /** Marks a report seen and adds the issue number to its note. Doing it twice changes nothing more. */
  markSeen(id: number, issueNumber: number): Promise<void>;
}

function errorKindFor(status: number): AppErrorKind | null {
  if (status >= 200 && status < 300) return null;
  if (status >= 300 && status < 400) return 'redirected';
  if (status === 401) return 'refused';
  if (status === 404) return 'off';
  if (status === 429) return 'limited';
  if (status >= 500) return 'server';
  return 'unexpected';
}

// A 404 means the routes are off, unless the app says it is only this report that is missing (backend/feedback/service.py).
const missingReport = z.object({ detail: z.literal('Feedback not found') });
const archivedReport = z.object({ detail: z.literal('This report is archived') });

export function createAppClient(
  { appUrl, feedbackKey }: Pick<Settings, 'appUrl' | 'feedbackKey'>,
  { timeoutMs = TIMEOUT_MS, retryWaitMs = RETRY_WAIT_MS } = {},
): AppClient {
  async function ask(path: string, toSend?: object): Promise<unknown> {
    const url = appUrl + path;
    const headers = { 'X-Feedback-Key': feedbackKey };
    const reply = await (toSend
      ? send(url, headers, timeoutMs, toSend)
      : sendRead(url, headers, timeoutMs, retryWaitMs));
    if (typeof reply === 'string') throw new AppError(reply);
    const kind = errorKindFor(reply.status);
    if (kind === 'off' && missingReport.safeParse(parseJson(reply.text)).success) throw new AppError('missing');
    if (reply.status === 409) {
      throw new AppError(archivedReport.safeParse(parseJson(reply.text)).success ? 'archived' : 'noteFull');
    }
    if (kind) throw new AppError(kind, reply.headers);
    return parseJson(reply.text);
  }

  return {
    async listReports(status) {
      const query = status ? `?status=${status}` : '';
      const result = z.array(listedReport).safeParse(await ask(`/api/feedback-helper/reports${query}`));
      if (!result.success) throw new AppError('unexpected');
      return result.data;
    },
    async getReport(id) {
      const result = fullReport.safeParse(await ask(`/api/feedback-helper/reports/${id}`));
      if (!result.success) throw new AppError('unexpected');
      return result.data;
    },
    async getReportNames(id) {
      const result = reportNames.safeParse(await ask(`/api/feedback-helper/reports/${id}`));
      if (!result.success) throw new AppError('unexpected');
      return result.data;
    },
    async listReportNames() {
      const result = z.array(reportNames).safeParse(await ask('/api/feedback-helper/reports'));
      if (!result.success) throw new AppError('unexpected');
      return result.data;
    },
    async markSeen(id, issueNumber) {
      await ask(`/api/feedback-helper/reports/${id}/seen`, { issue_number: issueNumber });
    },
  };
}
