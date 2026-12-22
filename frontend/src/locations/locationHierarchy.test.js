import { describe, it, expect } from 'vitest';
import { pinPlacedChildren } from './locationHierarchy';
import { buildHierarchyForest } from './pages/LocationList';

// Robert's world, 2026-12-21: Erdalond is pinned on the Yaara map but its parent is the region Yuula.
const YAARA = { id: 11, name: 'Yaara', parent_location_id: null, pin_child_ids: [16, 20] };
const YUULA = { id: 16, name: 'Yuula', parent_location_id: 11, pin_child_ids: [] };
const ERDALOND = { id: 20, name: 'Erdalond', parent_location_id: 16, pin_child_ids: [] };
const LOOSE = { id: 21, name: 'Loose Camp', parent_location_id: null, pin_child_ids: [] };
const map = (...locs) => Object.fromEntries(locs.map(l => [l.id, l]));

describe('pinPlacedChildren — a location\'s own parent wins over a pin', () => {
  it('a pinned location with a parent of its own is not placed by the pin', () => {
    expect(pinPlacedChildren(YAARA, map(YAARA, YUULA, ERDALOND))).toEqual([]);
  });

  it('a pinned location with no parent is placed by the pin', () => {
    const yaara = { ...YAARA, pin_child_ids: [21] };
    expect(pinPlacedChildren(yaara, map(yaara, LOOSE))).toEqual([LOOSE]);
  });

  it('a pin places it when its parent is hidden from the reader', () => {
    // A player who cannot see Yuula still finds Erdalond where it is pinned.
    expect(pinPlacedChildren(YAARA, map(YAARA, ERDALOND))).toEqual([ERDALOND]);
  });

  it('skips pins to locations the reader cannot see', () => {
    expect(pinPlacedChildren({ ...YAARA, pin_child_ids: [99] }, map(YAARA))).toEqual([]);
  });
});

describe('buildHierarchyForest', () => {
  it('draws Erdalond under Yuula, its parent, not under Yaara where it is pinned', () => {
    const locs = [YAARA, YUULA, ERDALOND];
    const [tree] = buildHierarchyForest([YAARA], map(...locs), locs);
    expect(tree.children.map(c => c.loc.name)).toEqual(['Yuula']);
    expect(tree.children[0].children.map(c => c.loc.name)).toEqual(['Erdalond']);
  });
});
