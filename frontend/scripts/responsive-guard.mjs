/**
 * Responsive static guard — the heuristic ratchet beside the Playwright sweep (docs/systems/responsive.md).
 *
 * The sweep (e2e/sweep.mjs) is the real gate: no page may scroll sideways at any of the four widths. This
 * guard catches the three class patterns that most often cause that, at `npm test` time, without a browser:
 *   - grid:  `grid-cols-N` (N ≥ 3) with no breakpoint `*:grid-cols-*` beside it — 3+ columns on a 375px phone
 *   - width: an unprefixed `w-[NNNpx]` / `min-w-[NNNpx]` above 320px — wider than a phone's content area
 *   - hover: `opacity-0` + `group-hover:` without `pointer-coarse:` — a touchscreen has no hover, so the
 *            control can never be reached (use HOVER_REVEAL from src/shared/hoverReveal.js)
 *
 * "Same element" is approximated by the same source line: every string literal on a line counts together, so
 * `cn('grid grid-cols-3', wide && 'md:grid-cols-6')` is one element.
 *
 * Escape a real exception with a comment holding `responsive-ok: <reason>` on the line itself or the line
 * above it, e.g. a 3-column row of small badges: {/* responsive-ok: three short badges fit at 375px *\/}
 *
 * Run `node scripts/responsive-guard.mjs --write-baseline` (npm run responsive:baseline) to regenerate the
 * baseline after shrinking it. The test (src/test/responsiveGuard.test.js) fails a new hit AND a stale
 * baseline, so the baseline can only shrink.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SRC = path.resolve(HERE, '..', 'src');
export const BASELINE_PATH = path.join(SRC, 'test', 'responsiveGuard.baseline.json');
export const RULES = ['grid', 'width', 'hover'];
const MAX_PHONE_PX = 320;

const STRING = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/;
const ESCAPE = /responsive-ok:\s*[A-Za-z0-9]/; // a reason is required: `responsive-ok: */` does not count

/** The class-like tokens of every string literal on a line. */
function tokensOf(line) {
  const tokens = [];
  for (const m of line.matchAll(STRING)) tokens.push(...m[2].split(/\s+/).filter(Boolean));
  return tokens;
}

/** The rules a single source line breaks (ignoring escapes, which are per file context). */
export function lineHits(line) {
  if (COMMENT_LINE.test(line)) return [];
  const tokens = tokensOf(line);
  if (!tokens.length) return [];
  const hits = [];

  const bareWideGrid = tokens.some((t) => {
    const m = t.match(/^grid-cols-(\d+)$/);
    return m && Number(m[1]) >= 3;
  });
  if (bareWideGrid && !tokens.some((t) => /^[\w-]+:grid-cols-/.test(t))) hits.push('grid');

  if (tokens.some((t) => {
    const m = t.match(/^(?:min-)?w-\[(\d+)px\]$/);
    return m && Number(m[1]) > MAX_PHONE_PX;
  })) hits.push('width');

  if (tokens.includes('opacity-0')
    && tokens.some((t) => t.startsWith('group-hover:'))
    && !tokens.some((t) => t.startsWith('pointer-coarse:'))) hits.push('hover');

  return hits;
}

/** Every hit in one file's text: [{ line, rule, text }]. */
export function scanText(text) {
  const lines = text.split(/\r?\n/);
  return lines.flatMap((line, i) => {
    if (ESCAPE.test(line) || (i > 0 && ESCAPE.test(lines[i - 1]))) return [];
    return lineHits(line).map((rule) => ({ line: i + 1, rule, text: line.trim() }));
  });
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return walk(full);
    return e.name.endsWith('.jsx') && !/\.test\.jsx$/.test(e.name) ? [full] : [];
  });
}

/** { 'relative/path.jsx': { grid: n, width: n, hover: n } } for every non-test .jsx with a hit. */
export function scanSource(root = SRC) {
  const counts = {};
  const hits = {};
  for (const file of walk(root)) {
    const found = scanText(fs.readFileSync(file, 'utf8'));
    if (!found.length) continue;
    const rel = path.relative(root, file).split(path.sep).join('/');
    counts[rel] = Object.fromEntries(RULES.map((r) => [r, found.filter((h) => h.rule === r).length])
      .filter(([, n]) => n > 0));
    hits[rel] = found;
  }
  return { counts, hits };
}

/** The baseline file text: one line per file, sorted, so parallel branches conflict line-by-line. */
export function formatBaseline(counts) {
  const keys = Object.keys(counts).sort();
  if (!keys.length) return '{}\n';
  return `{\n${keys.map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(counts[k])}`).join(',\n')}\n}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { counts } = scanSource();
  if (process.argv.includes('--write-baseline')) {
    fs.writeFileSync(BASELINE_PATH, formatBaseline(counts));
    const total = Object.values(counts).reduce((s, c) => s + Object.values(c).reduce((a, b) => a + b, 0), 0);
    console.log(`responsive baseline: ${total} hits in ${Object.keys(counts).length} files → ${BASELINE_PATH}`);
  } else {
    process.stdout.write(formatBaseline(counts));
  }
}
