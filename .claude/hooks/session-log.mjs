/**
 * Session log — one markdown file per Claude Code session, under docs/sessions/YYYY-MM/DD/.
 *
 *   node session-log.mjs start   (SessionStart hook) — delete every zero-turn log, refresh INDEX.md
 *   node session-log.mjs stop    (Stop hook)         — create the log on the first real turn, then
 *                                                       append every new turn, refresh INDEX.md
 *
 * A log exists only for a session that did work: nothing is written until a turn has happened, so
 * a session opened and never prompted leaves no file (it used to leave an empty HHMM_session.md).
 *
 * Why a hook and not a CLAUDE.md instruction: "after every response, update the log" is exactly
 * the kind of rule that gets skipped (see feature-branch-guard.mjs). A hook runs every time and
 * costs no tokens.
 *
 * What the hook writes (mechanical, every turn):
 *   - frontmatter: session_id, date, started, branch, turns, stepped_in, last_uuid
 *   - "## Turn log": one entry per turn — Robert's prompt, Claude's final reply (both truncated),
 *     files Claude edited, commands run, and a ⚠ flag when Robert interrupted the turn
 *   - docs/sessions/_raw/<session_id>.jsonl: a copy of the full transcript (gitignored)
 *   - docs/sessions/INDEX.md: regenerated from every log's frontmatter, newest first
 *
 * What Claude writes (judgment, via /log): title, area, tags, summary, and the Summary /
 * Where Claude struggled / Decisions / Open threads sections. The hook never touches those.
 *
 * File naming: YYYY-MM/DD/HHMM_<session-name>.md (the date is in the directories). The name is
 * the session's title as the Claude Code tab shows it (the transcript's custom-title / ai-title),
 * re-checked every turn; before a title exists it falls back to the branch slug, and before that
 * to "session" (rare now that the file is only created after the first turn). The branch
 * alone can't name a log: two sessions on one branch would collide.
 *
 * The title also fills the `title:` frontmatter until /log writes a better one.
 *
 * Live player feedback is never copied: from the turn a session first uses the live feedback server, prompts and replies
 * are left out for the rest of it, and the file gets a neutral name (see LIVE_FEEDBACK_TOOL).
 *
 * Fail-open: any error exits 0 silently. A logging bug must never block a turn.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { redact } from './personal-info.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SESSIONS = path.join(ROOT, 'docs', 'sessions');
const RAW = path.join(SESSIONS, '_raw');
const INDEX = path.join(SESSIONS, 'INDEX.md');
const TURN_LOG_HEADING = '## Turn log';
const PROMPT_MAX = 600;
const REPLY_MAX = 900;
// Tools of the server connected to the live site (docs/tickets/feedback-mcp.md). Its reports are players' own words and this
// repository is public. The test copy's server is `feedback-local`, whose made-up reports are logged as usual.
const LIVE_FEEDBACK_TOOL = /^mcp__feedback__/;
const LIVE_FEEDBACK_TITLE = 'Live feedback session';
const NOT_COPIED = '_(not copied: this session read live player feedback)_';
const AREAS = ['character-system', 'campaign-tools', 'encyclopedia', 'backend', 'tooling'];

// ---------- small helpers ----------

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function readStdin() {
  try {
    return JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

function currentBranch() {
  try {
    return execFileSync('git', ['-C', ROOT, 'branch', '--show-current'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function branchSlug(branch) {
  if (!branch || branch === 'main' || branch === 'master') return '';
  return branch.replace(/^(feature|fix|bugfix|chore|qa)\//, '').replace(/[^a-zA-Z0-9-]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
}

function truncate(s, max) {
  const t = (s || '').trim();
  return t.length > max ? `${t.slice(0, max).trimEnd()} …` : t;
}

/** Quote a block of text as a markdown blockquote so headings/lists inside it can't break the log. */
function quote(s) {
  return s.split(/\r?\n/).map((l) => `> ${l}`).join('\n');
}

// ---------- frontmatter ----------

function parseLog(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const fm = {};
  if (!m) return { fm, body: text };
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { fm, body: text.slice(m[0].length) };
}

const FM_ORDER = ['session_id', 'title', 'date', 'started', 'branch', 'area', 'tags', 'issues', 'summary', 'turns', 'stepped_in', 'live_feedback', 'last_uuid'];

function serializeLog(fm, body) {
  const keys = [...FM_ORDER.filter((k) => k in fm), ...Object.keys(fm).filter((k) => !FM_ORDER.includes(k))];
  return `---\n${keys.map((k) => `${k}: ${fm[k]}`).join('\n')}\n---\n${body}`;
}

// ---------- locating / creating the log ----------

/** Every log file: docs/sessions/YYYY-MM/DD/HHMM_<slug>.md. */
function allLogs() {
  const out = [];
  if (!fs.existsSync(SESSIONS)) return out;
  const subdirs = (dir, re) => fs.readdirSync(dir)
    .filter((n) => re.test(n) && fs.statSync(path.join(dir, n)).isDirectory())
    .map((n) => path.join(dir, n));
  for (const month of subdirs(SESSIONS, /^\d{4}-\d{2}$/)) {
    for (const day of subdirs(month, /^\d{2}$/)) {
      for (const f of fs.readdirSync(day)) if (f.endsWith('.md')) out.push(path.join(day, f));
    }
  }
  return out;
}

function findLog(sessionId) {
  for (const file of allLogs()) {
    const head = fs.readFileSync(file, 'utf8').slice(0, 400);
    if (head.includes(`session_id: ${sessionId}`)) return file;
  }
  return null;
}

function createLog(sessionId, now = new Date()) {
  const branch = currentBranch();
  const slug = branchSlug(branch) || 'session';
  const dir = path.join(SESSIONS, ymd(now).slice(0, 7), ymd(now).slice(8, 10));
  fs.mkdirSync(dir, { recursive: true });
  const stamp = hm(now).replace(':', '');
  let file = path.join(dir, `${stamp}_${slug}.md`);
  for (let n = 2; fs.existsSync(file); n += 1) {
    file = path.join(dir, `${stamp}_${slug}-${n}.md`);
  }
  const fm = {
    session_id: sessionId,
    title: '',
    date: ymd(now),
    started: hm(now),
    branch: branch || 'unknown',
    area: '',
    tags: '[]',
    issues: '[]',
    summary: '',
    turns: '0',
    stepped_in: 'false',
    last_uuid: '',
  };
  const body = [
    '',
    `# Session ${ymd(now)} ${hm(now)}`,
    '',
    `<!-- Claude fills the sections below with /log. area is one of: ${AREAS.join(', ')} -->`,
    '',
    '## Summary',
    '',
    '_Not written yet — run /log._',
    '',
    '## Where Claude struggled / where Robert stepped in',
    '',
    '_Not written yet — run /log. Robert: add your own notes here too._',
    '',
    '## Decisions',
    '',
    '_None recorded._',
    '',
    '## Open threads',
    '',
    '_None recorded._',
    '',
    TURN_LOG_HEADING,
    '',
    '<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->',
    '',
  ].join('\n');
  fs.writeFileSync(file, serializeLog(fm, body));
  return file;
}

// ---------- transcript parsing ----------

function readTranscript(p) {
  if (!p || !fs.existsSync(p)) return [];
  const out = [];
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* skip partial line */ }
  }
  return out;
}

/**
 * The session's name as Claude Code shows it in the tab: a title Robert set by hand
 * (`custom-title`) wins over the generated one (`ai-title`); the latest of each wins.
 */
function sessionTitle(entries) {
  let ai = '';
  let custom = '';
  for (const e of entries) {
    if (e.type === 'ai-title' && e.aiTitle) ai = e.aiTitle;
    if (e.type === 'custom-title' && e.customTitle) custom = e.customTitle;
  }
  return (custom || ai).trim();
}

/** "Rune knight subclass QA" → "rune-knight-subclass-qa". */
function titleSlug(title) {
  return (title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '');
}

function blocks(entry) {
  const c = entry?.message?.content;
  if (typeof c === 'string') return [{ type: 'text', text: c }];
  return Array.isArray(c) ? c : [];
}

const usesLiveFeedback = (entry) => entry.type === 'assistant'
  && blocks(entry).some((b) => b.type === 'tool_use' && LIVE_FEEDBACK_TOOL.test(b.name));

const INTERRUPT_RE = /^\[Request interrupted by user/;

/** Turn a raw user text into what Robert actually typed (strip IDE/system wrappers, render slash commands). */
function cleanPrompt(raw) {
  let t = raw || '';
  const cmd = t.match(/<command-name>([\s\S]*?)<\/command-name>/);
  if (cmd) {
    const args = (t.match(/<command-args>([\s\S]*?)<\/command-args>/) || [])[1] || '';
    return `${cmd[1].trim()} ${args.trim()}`.trim();
  }
  t = t.replace(/<(system-reminder|ide_opened_file|ide_selection|ide_diagnostics|local-command-stdout|local-command-stderr|command-message)>[\s\S]*?<\/\1>/g, '');
  return t.trim();
}

/** Classify a user entry: 'prompt' (Robert typed something), 'interrupt', or null (tool result / meta). */
function userKind(entry) {
  if (entry.type !== 'user' || entry.isMeta || entry.isCompactSummary) return null;
  const bs = blocks(entry);
  if (bs.some((b) => b.type === 'tool_result')) return null;
  const text = bs.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  if (INTERRUPT_RE.test(text.trim())) return 'interrupt';
  return cleanPrompt(text) ? 'prompt' : null;
}

/**
 * Split the transcript AFTER lastUuid into turns. A turn starts at a prompt Robert typed and runs
 * until the next one. Returns [{ when, prompt, reply, files, commands, interrupted, live, lastUuid }].
 * `live`: this turn or an earlier one used the live feedback server, so its text must not be copied.
 */
function newTurns(entries, lastUuid, alreadyLive = false) {
  let start = 0;
  if (lastUuid) {
    const i = entries.findIndex((e) => e.uuid === lastUuid);
    if (i >= 0) start = i + 1;
  }
  const turns = [];
  let cur = null;
  let live = alreadyLive || entries.slice(0, start).some(usesLiveFeedback);
  for (const e of entries.slice(start)) {
    if (usesLiveFeedback(e)) {
      live = true;
      if (cur) cur.live = true;
    }
    const kind = userKind(e);
    if (kind === 'prompt') {
      const text = blocks(e).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      cur = { when: e.timestamp ? new Date(e.timestamp) : new Date(), prompt: cleanPrompt(text), texts: [], tools: 0, files: new Set(), commands: 0, interrupted: false, live, lastUuid: e.uuid };
      turns.push(cur);
      continue;
    }
    if (!cur) continue; // activity before any prompt in this window (e.g. resumed mid-turn): skip
    if (e.uuid) cur.lastUuid = e.uuid;
    if (kind === 'interrupt') { cur.interrupted = true; continue; }
    if (e.type !== 'assistant') continue;
    for (const b of blocks(e)) {
      if (b.type === 'text' && b.text?.trim()) cur.texts.push({ text: b.text, toolsBefore: cur.tools });
      if (b.type === 'tool_use') {
        cur.tools += 1;
        const fp = b.input?.file_path || b.input?.notebook_path;
        if (fp && /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(b.name)) {
          cur.files.add(path.relative(ROOT, fp).replace(/\\/g, '/') || fp);
        }
        if (b.name === 'Bash' || b.name === 'PowerShell') cur.commands += 1;
      }
    }
  }
  for (const t of turns) {
    // The reply is the text Claude wrote after its last tool call (its final answer); else its last text.
    const after = t.texts.filter((x) => x.toolsBefore === t.tools);
    const finalTexts = after.length ? after : t.texts.slice(-1);
    t.reply = finalTexts.map((x) => x.text).join('\n\n');
  }
  return turns;
}

function renderTurn(n, t) {
  const flag = t.interrupted ? ' ⚠ interrupted by Robert' : '';
  const meta = [];
  if (t.files.size) meta.push(`**Files edited:** ${[...t.files].map((f) => `\`${f}\``).join(', ')}`);
  if (t.commands) meta.push(`**Commands run:** ${t.commands}`);
  return [
    `### ${n}. ${ymd(t.when)} ${hm(t.when)}${flag}`,
    '',
    '**Robert:**',
    quote(t.live ? NOT_COPIED : truncate(t.prompt, PROMPT_MAX)),
    '',
    '**Claude:**',
    quote(t.live ? NOT_COPIED : truncate(t.reply, REPLY_MAX) || '_(no text reply)_'),
    ...(meta.length ? ['', meta.join(' · ')] : []),
    '',
  ].join('\n');
}

// ---------- INDEX.md ----------

function cell(s) {
  return (s || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

/** `[fighter, rune-knight]` → ['fighter', 'rune-knight']. */
function parseTags(s) {
  return (s || '').replace(/^\[|\]$/g, '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
}

const TAGS_FILE = path.join(SESSIONS, 'TAGS.md');

/**
 * The controlled vocabulary in docs/sessions/TAGS.md: every "- `tag`" line, grouped by its "## "
 * section. Returns { all, issues, subjects } — issues from the "Issues" section, subjects (the
 * class/subclass tags issues are counted against) from "Subject — classes and subclasses".
 */
function readVocabulary() {
  const out = { all: new Set(), issues: [], subjects: [] };
  if (!fs.existsSync(TAGS_FILE)) return out;
  let section = '';
  for (const line of fs.readFileSync(TAGS_FILE, 'utf8').split(/\r?\n/)) {
    if (line.startsWith('## ')) { section = line.slice(3).toLowerCase(); continue; }
    const m = line.match(/^- `([a-z0-9-]+)`/);
    if (!m) continue;
    out.all.add(m[1]);
    if (section.startsWith('issues')) out.issues.push(m[1]);
    if (section.includes('classes and subclasses')) out.subjects.push(m[1]);
  }
  return out;
}

function regenerateIndex() {
  const rows = [];
  for (const file of allLogs()) {
    const { fm, body } = parseLog(fs.readFileSync(file, 'utf8'));
    if (Number(fm.turns || 0) === 0) continue; // opened and closed without a prompt
    let firstPrompt = '';
    const m = body.match(/\*\*Robert:\*\*\r?\n((?:> .*\r?\n?)+)/);
    if (m) firstPrompt = m[1].replace(/^> /gm, '').replace(/\s+/g, ' ').trim();
    rows.push({
      key: `${fm.date} ${fm.started}`,
      date: fm.date,
      time: fm.started,
      link: path.relative(SESSIONS, file).replace(/\\/g, '/'),
      title: fm.title || path.basename(file, '.md').split('_').slice(1).join('_'),
      area: fm.area || '—',
      tags: parseTags(fm.tags),
      issues: parseTags(fm.issues),
      summary: fm.summary || truncate(firstPrompt, 120),
      turns: fm.turns,
      flag: fm.stepped_in === 'true' ? '⚠' : '',
    });
  }
  rows.sort((a, b) => (a.key < b.key ? 1 : -1));
  const lines = [
    '# Session index',
    '',
    '<!-- Regenerated after every response by .claude/hooks/session-log.mjs from each log\'s frontmatter. Do not edit by hand: edit the log\'s frontmatter (or run /log) instead. -->',
    '',
    `Areas: ${AREAS.map((a) => `\`${a}\``).join(' · ')}. ⚠ = Robert interrupted or took over at least once.`,
    'To find every session on a subject, use the **Tags** index at the bottom, or grep the logs\' frontmatter: `grep -rl "tags:.*rune-knight" docs/sessions`. Tag vocabulary: [TAGS.md](TAGS.md).',
    '',
  ];
  let month = '';
  for (const r of rows) {
    if (r.date.slice(0, 7) !== month) {
      month = r.date.slice(0, 7);
      lines.push(`## ${month}`, '', '| Date | Start | Session | Area | Tags | Issues | Summary | Turns | ⚠ |', '|---|---|---|---|---|---|---|---|---|');
    }
    lines.push(`| ${r.date} | ${r.time} | [${cell(r.title)}](${r.link}) | ${cell(r.area)} | ${cell(r.tags.join(', '))} | ${cell(r.issues.join(', '))} | ${cell(r.summary)} | ${r.turns} | ${r.flag} |`);
    const next = rows[rows.indexOf(r) + 1];
    if (!next || next.date.slice(0, 7) !== month) lines.push('');
  }
  if (!rows.length) lines.push('_No sessions logged yet._', '');

  // Tag index: tag → every session carrying it (newest first), so a search starts here.
  const byTag = new Map();
  for (const r of rows) for (const t of r.tags) byTag.set(t, [...(byTag.get(t) || []), r]);
  if (byTag.size) {
    lines.push('## Tags', '');
    for (const t of [...byTag.keys()].sort()) {
      const links = byTag.get(t).map((r) => `[${r.date} ${cell(r.title)}](${r.link})`).join(' · ');
      lines.push(`- **${t}** — ${links}`);
    }
    lines.push('');
  }

  // Issues: how often each problem recurs, overall and per class/subclass — the retro's metric.
  const vocab = readVocabulary();
  const withIssues = rows.filter((r) => r.issues.length);
  if (withIssues.length) {
    const issueNames = [...new Set([...vocab.issues, ...withIssues.flatMap((r) => r.issues)])]
      .filter((i) => withIssues.some((r) => r.issues.includes(i)));
    lines.push('## Issues', '');
    for (const i of issueNames) {
      const hits = withIssues.filter((r) => r.issues.includes(i));
      lines.push(`- **${i}** (${hits.length}) — ${hits.map((r) => `[${r.date} ${cell(r.title)}](${r.link})`).join(' · ')}`);
    }
    lines.push('');
    const subjects = vocab.subjects.filter((s) => withIssues.some((r) => r.tags.includes(s)));
    if (subjects.length) {
      lines.push('### Issues by class / subclass', '', `| Subject | ${issueNames.join(' | ')} |`, `|---|${issueNames.map(() => '---').join('|')}|`);
      for (const s of subjects) {
        const counts = issueNames.map((i) => withIssues.filter((r) => r.tags.includes(s) && r.issues.includes(i)).length || '');
        lines.push(`| ${s} | ${counts.join(' | ')} |`);
      }
      lines.push('');
    }
  }

  // Drift: tags used in a log that TAGS.md doesn't list. Add them there (or fix the log).
  if (vocab.all.size) {
    const unknown = [...new Set(rows.flatMap((r) => [...r.tags, ...r.issues]))].filter((t) => !vocab.all.has(t)).sort();
    if (unknown.length) {
      lines.push('## Tags not in TAGS.md', '', `${unknown.map((t) => `\`${t}\``).join(', ')} — add them to [TAGS.md](TAGS.md) or correct the log.`, '');
    }
  }
  fs.mkdirSync(SESSIONS, { recursive: true });
  fs.writeFileSync(INDEX, redact(lines.join('\n')));
}

// ---------- modes ----------

// A log exists ONLY for a session that actually did work. Start creates nothing: a session that is
// opened and never prompted (a new chat tab, a /clear) used to leave an empty `HHMM_session.md`
// placeholder behind. The log is created on the first Stop that has a real turn, stamped with the
// transcript's first timestamp, and renamed to its title in that same call.
function onStart(input) {
  if (!input.session_id) return;
  // Tidy: delete every log with zero turns, at once. Safe with no age cutoff, because onStop
  // rebuilds a log from the transcript if that session is ever prompted after all.
  for (const file of allLogs()) {
    const { fm } = parseLog(fs.readFileSync(file, 'utf8'));
    if (Number(fm.turns || 0) === 0) fs.unlinkSync(file);
  }
  regenerateIndex();
}

function onStop(input) {
  const id = input.session_id;
  if (!id) return;
  const entries = readTranscript(input.transcript_path);
  let file = findLog(id);
  if (!file) {
    // No log yet: only create one once there is a turn to record.
    if (!newTurns(entries, '').length) return;
    const first = entries.find((e) => e.timestamp);
    file = createLog(id, first ? new Date(first.timestamp) : new Date());
  }
  const { fm, body } = parseLog(fs.readFileSync(file, 'utf8'));

  const turns = newTurns(entries, fm.last_uuid, fm.live_feedback === 'true');
  if (turns.some((t) => t.live)) fm.live_feedback = 'true';
  let newBody = body;
  if (turns.length) {
    if (!newBody.includes(TURN_LOG_HEADING)) newBody = `${newBody.trimEnd()}\n\n${TURN_LOG_HEADING}\n\n`;
    let n = Number(fm.turns || 0);
    newBody = `${newBody.trimEnd()}\n\n${turns.map((t) => renderTurn(++n, t)).join('\n')}`;
    fm.turns = String(n);
    fm.last_uuid = turns[turns.length - 1].lastUuid || fm.last_uuid;
    if (turns.some((t) => t.interrupted)) fm.stepped_in = 'true';
  }

  const branch = currentBranch();
  if (branch) fm.branch = branch;
  // The session's own name (the tab title) names the file and, until /log writes one, the title.
  // A generated title can describe what was read, so a live feedback session gets a fixed one.
  const name = fm.live_feedback === 'true' ? LIVE_FEEDBACK_TITLE : sessionTitle(entries);
  if (name && !fm.title) fm.title = name;
  // The logs are committed to a public repository: personal information is removed here, not left to whoever ships.
  fs.writeFileSync(file, redact(serializeLog(fm, newBody.endsWith('\n') ? newBody : `${newBody}\n`)));

  // File name: HHMM_<session name>, falling back to the branch. Re-checked every turn, because
  // the title is generated after the first prompt and may change later (or be renamed by Robert).
  const slug = titleSlug(redact(name)) || branchSlug(branch);
  const stamp = path.basename(file).split('_')[0];
  if (slug && path.basename(file, '.md') !== `${stamp}_${slug}`) {
    let renamed = path.join(path.dirname(file), `${stamp}_${slug}.md`);
    for (let n = 2; fs.existsSync(renamed); n += 1) renamed = path.join(path.dirname(file), `${stamp}_${slug}-${n}.md`);
    fs.renameSync(file, renamed);
    file = renamed;
  }

  // Keep the full transcript next to the log (gitignored).
  if (input.transcript_path && fs.existsSync(input.transcript_path)) {
    fs.mkdirSync(RAW, { recursive: true });
    fs.copyFileSync(input.transcript_path, path.join(RAW, `${id}.jsonl`));
  }
  regenerateIndex();
}

try {
  const mode = process.argv[2];
  const input = readStdin();
  if (mode === 'start') onStart(input);
  else if (mode === 'stop') onStop(input);
} catch {
  // fail-open
}
process.exit(0);
