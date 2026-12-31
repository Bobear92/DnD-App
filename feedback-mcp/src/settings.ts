// The helper's settings, read once at startup from the environment (`node --env-file=…` fills it from local.env).
// A problem names the setting, never its value: someone may have pasted a secret into the wrong line.

export const LIVE_APP_URL = 'https://api.calledtothefire.com';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
// What backend/make_feedback_key.py makes. Checked here because Node repeats a header value it can't send in its error.
const KEY_FORMAT = /^feedback_[A-Za-z0-9_-]{43}$/;

const REPO_FORMAT = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
// The kind of GitHub token that can be limited to one repo. The older kind (ghp_…) opens every repo, so it is refused.
const TOKEN_FORMAT = /^github_pat_[A-Za-z0-9_]+$/;

export interface GithubSettings {
  repo: string; // owner/name
  token: string;
  /** With a test copy of the app, only a private repo may be used, so practice never reaches the public one. */
  mustBePrivate: boolean;
}

export interface Settings {
  appUrl: string;
  feedbackKey: string;
  /** undefined when both GitHub settings are blank: then the GitHub tools do not exist. */
  github: GithubSettings | undefined;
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

function readGithub(
  repoValue: string | undefined,
  tokenValue: string | undefined,
  mustBePrivate: boolean,
): GithubSettings | undefined {
  const repo = repoValue?.trim();
  const token = tokenValue?.trim();
  if (!repo && !token) return undefined;
  if (!repo) throw new SettingsError('GITHUB_REPO is blank but GITHUB_TOKEN is not. Fill in both, or neither');
  if (!token) throw new SettingsError('GITHUB_TOKEN is blank but GITHUB_REPO is not. Fill in both, or neither');
  if (!REPO_FORMAT.test(repo) || /\/\.{1,2}$/.test(repo)) throw new SettingsError('GITHUB_REPO must look like owner/name');
  if (!TOKEN_FORMAT.test(token)) {
    throw new SettingsError('GITHUB_TOKEN must be a fine-grained token, which starts with github_pat_');
  }
  return { repo, token, mustBePrivate };
}

export function readSettings(env: Record<string, string | undefined>): Settings {
  const appUrl = readAppUrl(env['APP_URL']);
  return {
    appUrl,
    feedbackKey: readFeedbackKey(env['APP_FEEDBACK_KEY']),
    github: readGithub(env['GITHUB_REPO'], env['GITHUB_TOKEN'], appUrl !== LIVE_APP_URL),
  };
}
