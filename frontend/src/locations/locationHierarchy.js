/**
 * The locations a pin on `loc`'s maps places UNDER it in the hierarchy. A location's own parent always wins: a pin
 * only places a location that has no parent the reader can see. Without this, a city pinned on the world map AND
 * given a region as its parent was drawn under the world — the tree visits the world's children first and draws each
 * location once — and never under its region (Robert, 2026-12-21: Erdalond under Yuula).
 *
 * locMap: { [id]: location } of what the reader can see.
 */
export function pinPlacedChildren(loc, locMap) {
  return (loc.pin_child_ids ?? [])
    .map(id => locMap[id])
    .filter(child => child && child.parent_location_id !== loc.id
      && (child.parent_location_id == null || !locMap[child.parent_location_id]));
}
