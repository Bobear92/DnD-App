/**
 * The session logs are public, and players' feedback must not reach them. Once a session uses the live feedback server
 * (`mcp__feedback__…`), .claude/hooks/session-log.mjs stops copying its prompts, replies and title.
 * Runs the real hook from a temporary folder, because it writes beside itself.
 */
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const HOOKS = path.resolve(process.cwd(), '..', '.claude', 'hooks');
const LIVE = 'mcp__feedback__list_feedback';
const LOCAL = 'mcp__feedback-local__list_feedback';

const made = [];
afterEach(() => made.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

function newRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'session-log-'));
  made.push(root);
  const hooks = path.join(root, '.claude', 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of ['session-log.mjs', 'personal-info.mjs']) fs.copyFileSync(path.join(HOOKS, f), path.join(hooks, f));

  const entries = [];
  const add = (type, content) => entries.push({
    type, uuid: `u${entries.length}`, timestamp: '2026-12-29T10:00:00.000Z', message: { content },
  });
  return {
    title: (aiTitle) => entries.push({ type: 'ai-title', aiTitle }),
    turn(prompt, reply, tool) {
      add('user', prompt);
      if (tool) add('assistant', [{ type: 'tool_use', name: tool, input: {} }]);
      add('assistant', [{ type: 'text', text: reply }]);
    },
    /** Run the Stop hook, then return the log, the index and the log's file name. */
    stop() {
      const transcript = path.join(root, 'transcript.jsonl');
      fs.writeFileSync(transcript, entries.map((e) => JSON.stringify(e)).join('\n'));
      spawnSync('node', [path.join(hooks, 'session-log.mjs'), 'stop'], {
        input: JSON.stringify({ session_id: 's1', transcript_path: transcript }), encoding: 'utf8',
      });
      const sessions = path.join(root, 'docs', 'sessions');
      const file = fs.readdirSync(sessions, { recursive: true }).map(String).find((f) => /\d{4}_.*\.md$/.test(f));
      return {
        log: fs.readFileSync(path.join(sessions, file), 'utf8'),
        index: fs.readFileSync(path.join(sessions, 'INDEX.md'), 'utf8'),
        name: path.basename(file),
      };
    },
  };
}

describe('session log and live feedback', () => {
  it('copies nothing from a turn that read live feedback', () => {
    const repo = newRepo();
    repo.title('Aldric cannot save');
    repo.turn('What did Aldric report?', 'Aldric says saving is broken', LIVE);
    const { log, index, name } = repo.stop();
    expect(log).toContain('live_feedback: true');
    expect(log).toContain('not copied: this session read live player feedback');
    expect(name).toMatch(/_live-feedback-session\.md$/);
    expect(log + index + name).not.toMatch(/aldric/i);
  });

  it('stays that way for later turns, and keeps the earlier ones', () => {
    const repo = newRepo();
    repo.turn('Fix the calendar', 'Calendar fixed');
    repo.stop();
    repo.turn('Any feedback?', 'Aldric says saving is broken', LIVE);
    repo.stop();
    repo.turn('Tell me more about Aldric', 'Aldric plays on a phone');
    const { log, index } = repo.stop();
    expect(log).toContain('Calendar fixed');
    expect(log).toContain('turns: 3');
    expect(log + index).not.toMatch(/aldric/i);
  });

  it('logs a session on the test copy as usual', () => {
    const repo = newRepo();
    repo.title('Sample feedback');
    repo.turn('Any feedback?', 'Five made-up reports', LOCAL);
    const { log, name } = repo.stop();
    expect(log).toContain('Five made-up reports');
    expect(log).not.toContain('live_feedback');
    expect(name).toMatch(/_sample-feedback\.md$/);
  });
});
