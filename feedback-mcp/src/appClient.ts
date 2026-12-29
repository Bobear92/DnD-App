// The only code that talks to the app, and the only code that uses the key.
//
// Every failure becomes an AppError with fixed wording. Node's own errors are never passed on: they can repeat what was
// sent, and an error's text goes to the model. `kind` is for deciding what is safe to retry (ticket T5).
import * as z from 'zod';

import type { Settings } from './settings.js';

const TIMEOUT_MS = 10_000;

export const REPORT_STATUSES = ['new', 'seen', 'done'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

const MESSAGES = {
  timeout: 'The app did not answer in time. It may be starting up; try again in a minute.',
  unreachable: 'Could not connect to the app. Check that it is running and that APP_URL is right.',
  refused: 'The app refused the feedback key. It may be wrong or expired; a new one may be needed.',
  off: "The app's feedback helper routes are off. FEEDBACK_KEY_HASH and FEEDBACK_KEY_EXPIRES may not be set there.",
  redirected: 'The app sent the request to another address. The helper does not follow it, to protect the key.',
  server: 'The app had an error of its own. Try again later.',
  unexpected: 'The app sent a reply the helper does not understand. The two may be different versions.',
} as const;

export type AppErrorKind = keyof typeof MESSAGES;

export class AppError extends Error {
  override name = 'AppError';
  readonly kind: AppErrorKind;

  constructor(kind: AppErrorKind) {
    super(MESSAGES[kind]);
    this.kind = kind;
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

export interface AppClient {
  /** Newest first. With no status: everything except `done`. */
  listReports(status?: ReportStatus): Promise<ListedReport[]>;
}

function errorKindFor(status: number): AppErrorKind | null {
  if (status >= 200 && status < 300) return null;
  if (status >= 300 && status < 400) return 'redirected';
  if (status === 401) return 'refused';
  if (status === 404) return 'off';
  if (status >= 500) return 'server';
  return 'unexpected';
}

export function createAppClient({ appUrl, feedbackKey }: Settings, timeoutMs = TIMEOUT_MS): AppClient {
  async function get(path: string): Promise<unknown> {
    const signal = AbortSignal.timeout(timeoutMs); // covers reading the reply, not only waiting for it to start
    let text: string;
    try {
      const response = await fetch(appUrl + path, {
        headers: { 'X-Feedback-Key': feedbackKey },
        redirect: 'manual', // following one would send the key to wherever it points
        signal,
      });
      const kind = errorKindFor(response.status);
      if (kind) {
        await response.body?.cancel();
        throw new AppError(kind);
      }
      text = await response.text();
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(signal.aborted ? 'timeout' : 'unreachable');
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new AppError('unexpected');
    }
  }

  return {
    async listReports(status) {
      const query = status ? `?status=${status}` : '';
      const result = z.array(listedReport).safeParse(await get(`/api/feedback-helper/reports${query}`));
      if (!result.success) throw new AppError('unexpected');
      return result.data;
    },
  };
}
