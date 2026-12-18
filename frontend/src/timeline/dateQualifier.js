// How a timeline event's start date reads — the backend's `date_qualifier` (timeline/models.py).
// For lore dated only loosely: "Before 30,000 BBF", "After …", "c. 25,783 BBF" (Robert, 2026-12-17).
// The backend sorts 'before' ahead of its year's events and 'after' behind them.

export const DATE_QUALIFIERS = [
  { value: 'on', label: 'On' },
  { value: 'before', label: 'Before' },
  { value: 'after', label: 'After' },
  { value: 'around', label: 'Around (c.)' },
];

const PREFIX = { before: 'Before ', after: 'After ', around: 'c. ' };

/** The words put in front of a date: '' for 'on' or anything unknown. */
export function dateQualifierPrefix(qualifier) {
  return PREFIX[qualifier] ?? '';
}
