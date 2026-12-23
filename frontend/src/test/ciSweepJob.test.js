// T14 (docs/tickets/responsive-design.md): the responsive sweep runs in CI and fails the build. This guards the job
// itself, so it cannot be dropped, softened to a warning, or stop leaving its screenshots behind without a red test.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const CI = fs.readFileSync(path.resolve(__dirname, '../../../.github/workflows/ci.yml'), 'utf8');

// The `responsive:` job's block: from its key to the next top-level job key (or the end of the file).
function jobBlock(name) {
  const start = CI.search(new RegExp(`^  ${name}:\\s*$`, 'm'));
  if (start < 0) return null;
  const rest = CI.slice(start + 1);
  const next = rest.search(/^  [A-Za-z0-9_-]+:\s*$/m);
  return next < 0 ? CI.slice(start) : CI.slice(start, start + 1 + next);
}

describe('CI responsive sweep job', () => {
  const job = jobBlock('responsive');

  it('exists', () => {
    expect(job).not.toBeNull();
  });

  it('runs the whole sweep as a hard gate', () => {
    // The full sweep: no --only / --widths / --as filter, which would quietly skip routes.
    const run = job.match(/run:\s*node e2e\/sweep\.mjs([^\n]*)/);
    expect(run).not.toBeNull();
    expect(run[1]).not.toMatch(/--only|--widths|--as\b/);
    // A failing sweep must fail the job.
    expect(job).not.toMatch(/continue-on-error:\s*true/);
    expect(job).not.toMatch(/sweep\.mjs[^\n]*\|\|\s*true/);
  });

  it('sweeps all three engines: Chromium (Android/Pixel), WebKit (iPhone/iPad), Firefox, none cancelling the others', () => {
    expect(job).toMatch(/engine:\s*\[chromium, webkit, firefox\]/);
    expect(job).toMatch(/fail-fast:\s*false/);
    expect(job).toMatch(/run:\s*node e2e\/sweep\.mjs --engine \$\{\{ matrix\.engine \}\}/);
    expect(job).toMatch(/playwright install --with-deps \$\{\{ matrix\.engine \}\}/);
  });

  it('works on an *_e2e database, never dev or test', () => {
    const url = job.match(/E2E_DATABASE_URL:\s*(\S+)/);
    expect(url).not.toBeNull();
    expect(url[1]).toMatch(/\/[A-Za-z0-9_]+_e2e$/);
    expect(job).toMatch(/python seed_e2e\.py\s*$/m);
  });

  it('uploads the screenshots and report even when the sweep fails', () => {
    const upload = job.slice(job.indexOf('upload-artifact'));
    expect(job).toMatch(/if:\s*always\(\)\s*\n\s*uses:\s*actions\/upload-artifact/);
    expect(upload).toMatch(/path:\s*frontend\/e2e\/screenshots\//);
  });

  it('runs on pull requests', () => {
    expect(CI).toMatch(/^on:[\s\S]*^\s{2}pull_request:/m);
  });
});
