// Reading again after a failure that may pass. Only for reads: `sendRead` has no way to send data, so it cannot be used to
// create or change anything by mistake.
import { setTimeout as sleep } from 'node:timers/promises';

import { send, type Reply } from './http.js';

export const RETRY_WAIT_MS = 1000;
const MAX_RETRIES = 3;
const MAX_RETRY_AFTER_S = 30; // longer than this, the user is told instead of left waiting

/** Waits about 1, 2, then 4 times `baseMs`, plus a random extra so that many programs do not all try again together. */
export async function backOff(retry: number, baseMs: number, atLeastMs = 0): Promise<void> {
  await sleep(Math.max(baseMs * 2 ** retry, atLeastMs) + Math.random() * baseMs);
}

/** The wait the server asked for, in seconds. The header holds a number of seconds or a date. */
export function retryAfter(headers: Headers): number | undefined {
  const value = headers.get('retry-after')?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

/** Added to an error message. Our own words and a number, so it is safe to show the model. */
export function waitAdvice(headers: Headers | undefined): string {
  const seconds = headers && retryAfter(headers);
  return seconds ? ` It asked for a wait of ${seconds} seconds.` : '';
}

function mayPass(reply: Awaited<ReturnType<typeof send>>): boolean {
  if (typeof reply === 'string') return true; // a timeout or a lost connection
  if (reply.status === 429 || reply.status >= 500) return true;
  return reply.status === 403 && reply.headers.has('retry-after'); // how GitHub reports some of its limits
}

/** A GET, tried again up to 3 times. Gives the last reply, whatever it was. */
export async function sendRead(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
  baseWaitMs: number,
): Promise<Reply | 'timeout' | 'unreachable'> {
  for (let retry = 0; ; retry++) {
    const reply = await send(url, headers, timeoutMs);
    if (retry === MAX_RETRIES || !mayPass(reply)) return reply;
    const asked = typeof reply === 'string' ? 0 : (retryAfter(reply.headers) ?? 0);
    if (asked > MAX_RETRY_AFTER_S) return reply;
    await backOff(retry, baseWaitMs, asked * 1000);
  }
}
