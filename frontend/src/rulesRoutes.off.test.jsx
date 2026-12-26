// The stub App.jsx mounts in a rules-off build (VITE_RULES_ENABLED=false): old rules links must land somewhere real, and
// the stub must cover every address rulesRoutes.jsx has, or a new rules page would be a blank screen in production.
import fs from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, matchPath, useLocation } from 'react-router-dom';
import rulesOff from './rulesRoutes.off';

const read = (f) => fs.readFileSync(path.resolve(__dirname, f), 'utf8');
const paths = (src) => [...src.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]);

function Where() {
  return <p>at {useLocation().pathname}</p>;
}

const visit = (url) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      {rulesOff}
      <Route path="*" element={<Where />} />
    </Routes>
  </MemoryRouter>,
);

describe('rulesRoutes.off', () => {
  it.each([
    ['/campaigns/7/characters', '/campaigns/7/dashboard'],
    ['/campaigns/7/characters/3', '/campaigns/7/dashboard'],
    ['/campaigns/7/encounters', '/campaigns/7/dashboard'],
    ['/campaigns/7/encyclopedia/mechanics/jump', '/campaigns/7/dashboard'],
    ['/worlds/2/characters', '/worlds/2/locations'],
    ['/worlds/2/campaigns/7/characters/3', '/worlds/2/locations'],
  ])('sends %s to %s', (from, to) => {
    visit(from);
    expect(screen.getByText(`at ${to}`)).toBeInTheDocument();
  });

  it('covers every rules route', () => {
    const off = paths(read('rulesRoutes.off.jsx'));
    const on = paths(read('rulesRoutes.jsx'));
    expect(on.length).toBeGreaterThan(15);
    const uncovered = on.filter((p) => !off.some((o) => matchPath(o, p.replace(/:(\w+)/g, '$1'))));
    expect(uncovered).toEqual([]);
  });

  it('App.jsx and the stub never import a rules page directly', () => {
    for (const f of ['App.jsx', 'rulesRoutes.off.jsx']) {
      expect(read(f)).not.toMatch(/from\s+'[^']*\/(characters|encounters|encyclopedia)\//);
    }
  });
});
