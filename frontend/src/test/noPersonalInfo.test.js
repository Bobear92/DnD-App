/**
 * Personal information never reaches GitHub (the repository is public). The patterns live in
 * .claude/hooks/personal-info.mjs, shared with the session-log hook (which removes matches) and .githooks/pre-commit
 * (which refuses them). Samples are assembled from parts so this file doesn't match itself.
 */
import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { redact, findPersonalInfo, EXEMPT } from '../../../.claude/hooks/personal-info.mjs';

const REPO = path.resolve(process.cwd(), '..');
const MAIL = ['someone.real', 'gmail.com'].join('@');
const IP = ['203', '0', '113', '7'].join('.');
const MANAGER = ['Bit', 'warden'].join('');
const HOME = ['C:', 'Users', 'someone', 'app'].join('\\');

describe('redact', () => {
  it('removes emails, IPs, home folders and account tools from a log', () => {
    const out = redact(`mail ${MAIL}, rule ${IP}/32, saved in ${MANAGER}, at ${HOME}`);
    expect(out).toBe('mail (email removed), rule (IP removed)/32, saved in (password manager), at C:\\Users\\<user>\\app');
    expect(findPersonalInfo(out)).toEqual([]);
  });

  it('leaves test accounts, loopback addresses and version numbers alone', () => {
    const text = 'gm@dnd.com, hello@calledtothefire.com, 127.0.0.1, 0.0.0.0/0, v3.12.8';
    expect(redact(text)).toBe(text);
  });
});

describe('tracked files', () => {
  it('hold no personal information', () => {
    const files = execFileSync('git', ['-C', REPO, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0')
      .filter((f) => /\.(md|js|jsx|mjs|py|json|ya?ml|html|css|sh|txt|toml|ini|example)$/.test(f) && !EXEMPT.test(f));
    expect(files.length).toBeGreaterThan(500);
    const hits = files.filter((f) => fs.existsSync(path.join(REPO, f)))
      .flatMap((f) => findPersonalInfo(fs.readFileSync(path.join(REPO, f), 'utf8'), f).map((name) => `${f}: ${name}`));
    expect(hits).toEqual([]);
  });
});

describe('pre-commit', () => {
  const made = [];
  afterAll(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

  function commit(content, email = 'test@example.com') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'personal-info-'));
    made.push(dir);
    const git = (...a) => spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
    git('init', '-q', '-b', 'feature/x');
    for (const [k, v] of [['user.name', 'Test'], ['user.email', email], ['commit.gpgsign', 'false'],
      ['core.hooksPath', path.join(REPO, '.githooks').replace(/\\/g, '/')]]) git('config', k, v);
    fs.writeFileSync(path.join(dir, 'a.md'), `${content}\n`);
    git('add', '.');
    return git('commit', '-q', '-m', 'x');
  }

  it('refuses a personal address, naming the file but not the address', () => {
    const r = commit(`write to ${MAIL}`);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('a.md:1');
    expect(r.stderr).not.toContain(MAIL);
  });

  it('refuses a commit signed with a personal address', () => {
    expect(commit('fine', MAIL).status).not.toBe(0);
  });

  it('lets a clean commit through', () => {
    expect(commit('fine').status).toBe(0);
  });
});
