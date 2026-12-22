import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  lineHits, scanText, scanSource, formatBaseline, BASELINE_PATH,
} from '../../scripts/responsive-guard.mjs';
import { HOVER_REVEAL } from '@/shared/hoverReveal';

/**
 * Responsive static guard — a RATCHET (docs/systems/responsive.md).
 *
 * Flags, in non-test .jsx: a bare `grid-cols-N` (N ≥ 3), a fixed `w-/min-w-[NNNpx]` over 320px, and a
 * hover-only control (`opacity-0` + `group-hover:` with no `pointer-coarse:`). Existing hits sit in
 * responsiveGuard.baseline.json; a NEW hit fails, and so does a baseline that is now too big, so it can only
 * shrink. Regenerate it with `npm run responsive:baseline`. A real exception gets a
 * `responsive-ok: <reason>` comment on its line or the line above.
 *
 * The Playwright sweep (`/responsive-check`) is the real gate; this is the cheap heuristic beside it.
 * Lives in the test suite, not ESLint, for the same reason as noLevelAnnotations.
 */

describe('responsive guard detector', () => {
  it('flags the patterns that break a phone', () => {
    [
      ['<div className="grid grid-cols-3 gap-3">', 'grid'],
      ['<div className="grid grid-cols-6 gap-1">', 'grid'],
      ["<div className={cn('grid grid-cols-4', x && 'gap-2')}>", 'grid'],
      ['<div className="min-w-[480px] p-2">', 'width'],
      ['<aside className="w-[400px]">', 'width'],
      ['<div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">', 'hover'],
      ["className={cn('absolute top-2', 'opacity-0 group-hover:opacity-100')}", 'hover'],
    ].forEach(([line, rule]) => expect(lineHits(line), line).toContain(rule));
  });

  it('stays quiet on phone-safe classes', () => {
    [
      '<div className="grid grid-cols-1 sm:grid-cols-3 gap-3">',
      '<div className="grid grid-cols-2 gap-3">',
      '<div className="grid grid-cols-3 md:grid-cols-6 gap-2">',
      "<div className={cn('grid grid-cols-3', wide && 'lg:grid-cols-6')}>",
      '<div className="md:w-[400px] w-full">',
      '<div className="w-[220px] min-w-[190px]">',
      '<div className="max-w-[600px]">',
      '<span className="group-hover:underline">',
      `<div className="${HOVER_REVEAL}">`,
      '// <div className="grid grid-cols-3">',
      ' * `grid grid-cols-3 gap-3` in 23 files',
    ].forEach((line) => expect(lineHits(line), line).toEqual([]));
  });

  it('honours a responsive-ok escape on the line or the line above', () => {
    const escaped = [
      '{/* responsive-ok: three short badges fit at 375px */}',
      '<div className="grid grid-cols-3 gap-1">',
      '<div className="grid grid-cols-3 gap-1"> {/* responsive-ok: three badges */}',
    ].join('\n');
    expect(scanText(escaped)).toEqual([]);
    // An escape with no reason does not count, and it covers one line only.
    const bare = '{/* responsive-ok: */}\n<div className="grid grid-cols-3">\n<div className="grid grid-cols-3">';
    expect(scanText(bare).map((h) => h.line)).toEqual([2, 3]);
  });

  it('the shared hover fallback is visible on touch and still reveals on hover', () => {
    expect(HOVER_REVEAL).toMatch(/\bpointer-coarse:opacity-100\b/);
    expect(HOVER_REVEAL).toMatch(/\bgroup-hover:opacity-100\b/);
    expect(HOVER_REVEAL).toMatch(/\bfocus-within:opacity-100\b/);
  });
});

describe('responsive guard ratchet', () => {
  const { counts, hits } = scanSource();
  const baselineText = fs.readFileSync(BASELINE_PATH, 'utf8');
  const baseline = JSON.parse(baselineText);

  it('adds no new hit beyond the baseline', () => {
    const over = Object.entries(counts).flatMap(([file, c]) => Object.entries(c)
      .filter(([rule, n]) => n > (baseline[file]?.[rule] ?? 0))
      .flatMap(([rule]) => hits[file].filter((h) => h.rule === rule)
        .map((h) => `${file}:${h.line} [${rule}] ${h.text}`)));
    expect(
      over,
      'New responsive-guard hits. Make the layout phone-first (e.g. grid-cols-1 sm:grid-cols-3, w-full md:w-[400px], '
      + 'HOVER_REVEAL from @/shared/hoverReveal), or mark a real exception with {/* responsive-ok: <reason> */}:\n'
      + over.join('\n'),
    ).toEqual([]);
  });

  it('the baseline only shrinks (regenerate it after a fix)', () => {
    const stale = Object.entries(baseline).flatMap(([file, c]) => Object.entries(c)
      .filter(([rule, n]) => (counts[file]?.[rule] ?? 0) < n)
      .map(([rule, n]) => `${file} [${rule}] ${n} → ${counts[file]?.[rule] ?? 0}`));
    expect(stale, `Fewer hits than the baseline — run \`npm run responsive:baseline\`:\n${stale.join('\n')}`)
      .toEqual([]);
  });

  it('is one line per file, sorted, exactly as the generator writes it', () => {
    expect(baselineText.replace(/\r\n/g, '\n')).toBe(formatBaseline(baseline));
  });

  it('no hover-only control is left anywhere', () => {
    expect(Object.values(counts).some((c) => c.hover)).toBe(false);
  });
});
