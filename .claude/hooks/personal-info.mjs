/**
 * Personal information never reaches GitHub (Robert, 2026-12-27): this repository is public.
 *
 * ONE list of patterns, three users:
 *   - session-log.mjs runs every log and INDEX.md through redact() before writing it;
 *   - .githooks/pre-commit runs `node personal-info.mjs --staged`, which refuses a commit whose added lines, or whose
 *     author address, match;
 *   - frontend/src/test/noPersonalInfo.test.js scans every tracked file.
 *
 * This file is public too, so it holds only GENERIC patterns. Exact private words (an address, a surname, an account name)
 * go one per line in `.claude/personal-info.local.txt`, which is gitignored.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_TERMS = path.join(HERE, '..', 'personal-info.local.txt');

const isMd = (file) => file.endsWith('.md');
// Loopback, "any address" and public DNS servers identify nobody.
const SAFE_IP = /^(127\.|0\.0\.0\.0$|1\.1\.1\.1$|8\.8\.8\.8$)/;

/** `only(file)` limits a rule to files where a match is really personal (code holds sample IPs and real paths). */
export const RULES = [
  { name: 'personal email address', re: /[a-z0-9._%+-]+@(?:gmail|googlemail|yahoo|outlook|hotmail|live|icloud|aol|proton|protonmail)\.[a-z]{2,3}\b/gi, to: '(email removed)' },
  { name: 'IP address', re: /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.]*\d)/g, to: '(IP removed)', skip: (m) => SAFE_IP.test(m), only: isMd },
  { name: 'home folder path', re: /([\\/]Users[\\/]+)(?!<)[\w.-]+/g, to: '$1<user>', only: isMd },
  { name: 'password manager', re: /\b(?:[\w-]+\.)?(?:bitwarden|1password|lastpass|dashlane|keepass\w*)(?:\.com)?\b/gi, to: '(password manager)', only: isMd },
  { name: 'authenticator app', re: /\b(?:google|microsoft) authenticator\b/gi, to: 'an authenticator app', only: isMd },
];

function localRules() {
  if (!fs.existsSync(LOCAL_TERMS)) return [];
  return fs.readFileSync(LOCAL_TERMS, 'utf8').split(/\r?\n/).map((t) => t.trim()).filter((t) => t && !t.startsWith('#'))
    .map((t) => ({ name: 'private word (local list)', re: new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), to: '(removed)' }));
}

const rulesFor = (file) => [...RULES, ...localRules()].filter((r) => !r.only || r.only(file));

/** The text with every match replaced. `file` decides which rules apply (default: a markdown log). */
export function redact(text, file = 'log.md') {
  return rulesFor(file).reduce((t, r) => t.replace(r.re, (m, ...groups) => (r.skip?.(m) ? m : r.to.replace('$1', groups[0]))), text);
}

/** Names of the rules the text breaks. Never returns the match itself: this is printed in CI logs. */
export function findPersonalInfo(text, file = 'log.md') {
  return rulesFor(file).filter((r) => [...text.matchAll(r.re)].some((m) => !r.skip?.(m[0]))).map((r) => r.name);
}

/** Files that must spell the patterns out. */
export const EXEMPT = /(^|\/)(personal-info\.mjs|package-lock\.json)$/;

function checkStaged() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  const hits = [];
  let file = '';
  let line = 0;
  for (const l of git('-c', 'core.quotepath=off', 'diff', '--cached', '-U0', '--no-color', '--no-ext-diff', '--no-prefix').split('\n')) {
    if (l.startsWith('+++ ')) { file = l.slice(4).trim(); continue; }
    const hunk = l.match(/^@@ -\S+ \+(\d+)/);
    if (hunk) { line = Number(hunk[1]); continue; }
    if (!l.startsWith('+')) continue;
    if (!EXEMPT.test(file)) for (const name of findPersonalInfo(l.slice(1), file)) hits.push(`${file}:${line}  ${name}`);
    line += 1;
  }
  if (findPersonalInfo(git('var', 'GIT_AUTHOR_IDENT'), 'author').includes(RULES[0].name)) {
    hits.push('the commit author address is a personal one: git config user.email <id>+<login>@users.noreply.github.com');
  }
  if (!hits.length) return 0;
  console.error(`⛔ Personal information in this commit (the repository is public):\n\n  ${hits.join('\n  ')}\n\nRemove it, then commit again.`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === '--staged') {
  process.exit(checkStaged());
}
