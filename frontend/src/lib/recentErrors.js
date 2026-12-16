// The last few things that went wrong in this tab, attached to a Feedback report (docs/tickets/feedback-button.md T5).
//
// Two ring buffers of RECENT_LIMIT each: failed API calls (recorded by lib/apiClient.js, the one client) and script
// errors (window `error` / `unhandledrejection`, installed once from main.jsx, plus ErrorBoundary's render crashes).
// Never a request or response body, never a query string: method, path, status and time only — a body can hold a
// password or someone's private notes.

export const RECENT_LIMIT = 10;
const MAX_TEXT = 300;

const failedRequests = [];
const scriptErrors = [];
let installed = false;

function push(buffer, entry) {
  buffer.push(entry);
  if (buffer.length > RECENT_LIMIT) buffer.splice(0, buffer.length - RECENT_LIMIT);
}

const clip = (text) => {
  const s = String(text ?? '');
  return s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s;
};

/** The path of an axios request, without origin or query. */
function pathOf(config) {
  const raw = `${config?.baseURL || ''}${config?.url || ''}`;
  try {
    return new URL(raw, 'http://local').pathname;
  } catch {
    return raw.split('?')[0];
  }
}

/** Called by apiClient's response interceptor for every failed request. */
export function recordFailedRequest(error) {
  push(failedRequests, {
    method: (error?.config?.method || 'get').toUpperCase(),
    path: pathOf(error?.config),
    status: error?.response?.status ?? null,
    code: error?.response ? null : error?.code || 'NETWORK',
    at: new Date().toISOString(),
  });
}

/** A script or render error. `source` says where it was caught: 'window', 'promise', 'render'. */
export function recordError(error, source = 'window') {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : error;
  const where = error?.stack ? String(error.stack).split('\n').slice(1, 3).map((l) => l.trim()).join(' | ') : null;
  push(scriptErrors, { source, message: clip(message || 'Unknown error'), where: where ? clip(where) : null,
    at: new Date().toISOString() });
}

/** A copy of both buffers, oldest first — what a report carries in `context.recent`. */
export function recentErrors() {
  return { failed_requests: [...failedRequests], errors: [...scriptErrors] };
}

/** Listen for uncaught errors and rejected promises in `win` — once, however often it is called. */
export function installErrorCapture(win = typeof window !== 'undefined' ? window : undefined) {
  if (installed || !win) return;
  installed = true;
  win.addEventListener('error', (event) => recordError(event.error ?? event.message, 'window'));
  win.addEventListener('unhandledrejection', (event) => recordError(event.reason, 'promise'));
}

/** Tests only. */
export function _resetRecentErrors() {
  failedRequests.length = 0;
  scriptErrors.length = 0;
  installed = false;
}
