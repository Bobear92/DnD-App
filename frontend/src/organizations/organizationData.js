// What an organization is made of, for its list and its page. The sections match the backend's
// (gm/worlds/visibility.py "organization").

// Suggestions only: the type is free text.
export const TYPE_SUGGESTIONS = [
  'Council', 'Resistance', 'Guild', 'Cult', 'Order', 'Noble house', 'Religious order', 'Military',
  'Criminal syndicate', 'Trading company', 'Clan', 'Secret society',
];

// key → label; the keys are the backend's OrganizationStatus.
export const STATUSES = { active: 'Active', disbanded: 'Disbanded', secret: 'Secret', unknown: 'Unknown' };

export const FIELD_LABELS = {
  name: 'Name', org_type: 'Type', status: 'Status', summary: 'Summary', description: 'Description',
  goals: 'Goals', beliefs: 'Beliefs', methods: 'Methods', gm_notes: 'GM Notes',
};

export const BELIEFS_KEYS = ['goals', 'beliefs', 'methods'];
