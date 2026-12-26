// Every page must be in the responsive sweep (docs/tickets/responsive-design.md T1). Each `path=` in App.jsx appears
// in e2e/routes.js — written exactly the same — or in its SKIPPED list with a reason, so a new page cannot quietly
// miss the phone/tablet/laptop/monitor check. (The e2e database refusal is tested on the Python side, where it
// lives: backend/tests/test_seed_e2e.py.)
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROUTES, SKIPPED, DIALOGS, WIDTHS, fillPath, expandRoute } from '../../e2e/routes.js';

// The routes live in two files: App.jsx, and rulesRoutes.jsx for everything that needs the D&D rules.
const APP = ['../App.jsx', '../rulesRoutes.jsx'].map((f) => fs.readFileSync(path.resolve(__dirname, f), 'utf8')).join('\n');

export function appPaths(source) {
  return [...source.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]);
}

const FIXTURE = {
  campaignId: 1, worldId: 2, npcId: 3, locationId: 4, organizationId: 5, sessionId: 6, spellId: 7,
  item: { category: 'weapons', id: 8 }, className: 'Fighter', subclassName: 'Psi Warrior',
  characters: { fighter: 10, barbarian: 11, wizard: 12 },
};

describe('responsive sweep route coverage', () => {
  it('finds the routes in App.jsx (self-test: the regex still matches)', () => {
    expect(appPaths('<Route path="/a" element={x} />\n<Route path="/b/:id" element={y} />')).toEqual(['/a', '/b/:id']);
    expect(appPaths(APP).length).toBeGreaterThan(40);
  });

  it('sweeps or explicitly skips every route in App.jsx', () => {
    const swept = new Set(ROUTES.map((r) => r.path));
    const missing = appPaths(APP).filter((p) => !swept.has(p) && !(p in SKIPPED));
    expect(missing, `add these to frontend/e2e/routes.js (or SKIPPED, with a reason)`).toEqual([]);
  });

  it('has no stale entries: everything swept or skipped is still a route', () => {
    const real = new Set(appPaths(APP));
    expect([...ROUTES.map((r) => r.path), ...Object.keys(SKIPPED)].filter((p) => !real.has(p))).toEqual([]);
    for (const d of DIALOGS) expect(real.has(d.path), d.name).toBe(true);
  });

  it('gives every skip a reason and every route someone to visit it', () => {
    for (const [p, why] of Object.entries(SKIPPED)) expect(why.length, p).toBeGreaterThan(10);
    for (const r of ROUTES) expect(r.as.length, r.path).toBeGreaterThan(0);
  });

  it('fills every route from a complete fixture', () => {
    for (const r of ROUTES) {
      for (const v of expandRoute(r, FIXTURE)) expect(v.url, r.path).toMatch(/^\/[^:]*$/);
    }
    expect(fillPath('/x/:npcId', { ...FIXTURE, npcId: null })).toBeNull();
    expect(fillPath('/c/:className/:subclassName', FIXTURE)).toBe('/c/Fighter/Psi%20Warrior');
  });

  it('visits each character route once per e2e character', () => {
    const sheet = ROUTES.find((r) => r.path === '/campaigns/:campaignId/characters/:characterId');
    expect(expandRoute(sheet, FIXTURE).map((v) => v.url)).toEqual([
      '/campaigns/1/characters/10', '/campaigns/1/characters/11', '/campaigns/1/characters/12',
    ]);
  });

  it('visits the class page for the fixture class and for Sorcerer (the widest progression table)', () => {
    const cls = ROUTES.find((r) => r.path === '/campaigns/:campaignId/encyclopedia/classes/:className');
    expect(expandRoute(cls, FIXTURE)).toEqual([
      { label: 'Fighter', url: '/campaigns/1/encyclopedia/classes/Fighter' },
      { label: 'Sorcerer', url: '/campaigns/1/encyclopedia/classes/Sorcerer' },
    ]);
  });

  it('checks every device class: the narrowest phone, a phone sideways, a tablet, a laptop, a monitor', () => {
    expect(WIDTHS.map((w) => [w.name, w.width, w.height])).toEqual([
      ['phone', 360, 780], ['phone-landscape', 844, 390], ['tablet', 768, 1024], ['laptop', 1280, 800], ['monitor', 1920, 1080],
    ]);
    // Phones (either way up) are mobile + touch; the tablet is touch; laptop and monitor are mouse.
    expect(WIDTHS.filter((w) => w.mobile).map((w) => w.name)).toEqual(['phone', 'phone-landscape']);
    expect(WIDTHS.filter((w) => w.touch).map((w) => w.name)).toEqual(['phone', 'phone-landscape', 'tablet']);
    // No common phone is narrower than the phone width (many Androids are 360; the Pixel is 412, iPhones 375+).
    expect(Math.min(...WIDTHS.map((w) => w.width))).toBeLessThanOrEqual(360);
  });
});
