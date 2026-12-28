/**
 * The GM's Player View of one piece of world content (an NPC, location, organization): the piece cut down to what is
 * shared with someone, the way the server cuts it for a real player. The server says which sections are shared and
 * which fields each holds (`shared_sections`, `section_fields`: backend gm/worlds/visibility.py GmMarks), so no field
 * list is kept here. A piece without those marks (a real player's, already cut) comes back unchanged.
 */
export function asPlayersSee(piece) {
  if (!piece?.shared_sections || !piece.section_fields) return piece;
  const shared = piece.is_shared === false ? [] : piece.shared_sections;
  const seen = { ...piece, gm_notes: null, revealed_sections: shared };
  Object.entries(piece.section_fields).forEach(([section, fields]) => {
    if (!shared.includes(section)) fields.forEach(f => { if (f in seen) seen[f] = null; });
  });
  return seen;
}
