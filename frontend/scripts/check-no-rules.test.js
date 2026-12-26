// The gate on the public bundle (CI builds with VITE_RULES_ENABLED=false, then runs check-no-rules.mjs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RULES_PHRASES, findRules } from './check-no-rules.mjs';

const SRC = path.resolve(__dirname, '../src');
const source = fs.readdirSync(SRC, { recursive: true }).map(String)
  .filter((f) => /\.jsx?$/.test(f) && !/\.test\./.test(f))
  .map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');

describe('check-no-rules', () => {
  it('looks for phrases that really are in the source, so the check cannot pass by going stale', () => {
    // An apostrophe is escaped inside a single-quoted string.
    const missing = RULES_PHRASES.filter((p) => !source.includes(p) && !source.includes(p.replace("'", "\\'")));
    expect(missing).toEqual([]);
  });

  it('reports a phrase with its file, and passes a clean folder', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'no-rules-'));
    try {
      fs.mkdirSync(path.join(dir, 'assets'));
      fs.writeFileSync(path.join(dir, 'assets', 'clean.js'), 'const a = "Locations";');
      expect(findRules(dir)).toEqual({ scanned: 1, hits: [] });
      fs.writeFileSync(path.join(dir, 'assets', 'bad.js'), 'const a = "Rune Knight";');
      expect(findRules(dir).hits).toEqual([expect.stringMatching(/bad\.js: Rune Knight$/)]);
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });
});
