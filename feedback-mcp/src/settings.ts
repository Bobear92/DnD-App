// The helper's two settings, read once at startup from the environment (`node --env-file=…` fills it from local.env).
// A problem names the setting, never its value: someone may have pasted the key into the wrong line.

export const LIVE_APP_URL = 'https://api.calledtothefire.com';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
// What backend/make_feedback_key.py makes. Checked here because Node repeats a header value it can't send in its error.
const KEY_FORMAT = /^feedback_[A-Za-z0-9_-]{43}$/;

export interface Settings {
  appUrl: string;
  feedbackKey: string;
}

export class SettingsError extends Error {
  override name = 'SettingsError';
}

/** The app's address, if it is this computer or the live site. Anything else could be sent the key by mistake. */
function readAppUrl(value: string | undefined): string {
  const text = value?.trim();
  if (!text) throw new SettingsError('APP_URL is blank');
  const refused = new SettingsError(`APP_URL must be http://localhost:<port> or ${LIVE_APP_URL}`);

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw refused;
  }
  // Nothing after the address: no path, query or sign-in details.
  if (url.href !== `${url.origin}/`) throw refused;

  const isLocal = url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
  if (!isLocal && url.origin !== LIVE_APP_URL) throw refused;
  return url.origin;
}

function readFeedbackKey(value: string | undefined): string {
  const key = value?.trim();
  if (!key) throw new SettingsError('APP_FEEDBACK_KEY is blank');
  if (!KEY_FORMAT.test(key)) throw new SettingsError('APP_FEEDBACK_KEY is not a key made by make_feedback_key.py');
  return key;
}

export function readSettings(env: Record<string, string | undefined>): Settings {
  return { appUrl: readAppUrl(env['APP_URL']), feedbackKey: readFeedbackKey(env['APP_FEEDBACK_KEY']) };
}
