// What a Feedback report carries automatically, besides the message (docs/tickets/feedback-button.md T2).
//
// The ids say WHICH world / campaign / character the sender was looking at; the server checks each against the
// sender's access and resolves the names itself (backend feedback/service.py) — an id here is a hint, never trusted.
// `context` is the rest: where they were and on what. Never record content here (no message bodies, no form fields):
// the server builds the snapshot of what was on screen (T5) from the record id the page names (npc / location /
// organization / session / character). `context.recent` is the last failed calls and script errors (lib/recentErrors.js).

import { matchPath } from 'react-router-dom';
import { recentErrors } from '@/lib/recentErrors';

/** Baked in at build time by vite.config.js (the deployed commit, or the local HEAD); 'dev' when missing. */
// eslint-disable-next-line no-undef
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

const toId = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Ids named by the URL itself. Patterns are checked most specific first; `end: false` so a sub-page still matches. */
const ID_PATTERNS = [
  '/worlds/:worldId/campaigns/:campaignId/characters/:characterId',
  '/:scope/:scopeId/npcs/:npcId',
  '/:scope/:scopeId/locations/:locationId',
  '/:scope/:scopeId/organizations/:organizationId',
  '/campaigns/:campaignId/sessions/:sessionId',
  '/worlds/:worldId',
  '/campaigns/:campaignId/characters/:characterId',
  '/campaigns/:campaignId',
];

/** URL param → payload key. `record` ids name the record on screen, for the server-built snapshot. */
const PARAM_KEYS = {
  worldId: 'world_id', campaignId: 'campaign_id', characterId: 'character_id',
  npcId: 'npc_id', locationId: 'location_id', organizationId: 'organization_id', sessionId: 'session_id',
};

export function idsFromPath(pathname) {
  const ids = Object.fromEntries(Object.values(PARAM_KEYS).map((key) => [key, null]));
  for (const pattern of ID_PATTERNS) {
    const match = matchPath({ path: pattern, end: false }, pathname || '');
    if (!match) continue;
    const { scope, scopeId, ...params } = match.params;
    if (scope === 'worlds') params.worldId = scopeId;
    if (scope === 'campaigns') params.campaignId = scopeId;
    for (const [param, key] of Object.entries(PARAM_KEYS)) {
      ids[key] ??= toId(params[param]); // "create" / "new" pages are not ids
    }
  }
  return ids;
}

/**
 * The ids and context for a report sent from `location`, given the selected campaign (CampaignContext).
 * The selected campaign fills a gap only when the page belongs to it: a campaign page names its campaign in the URL
 * (its world comes from the context when it is the same campaign); a world page uses it only when it is in that world.
 * On the campaign-selection screen a remembered campaign is stale, so nothing is taken from it.
 */
export function captureContext({ location, campaign, win = typeof window !== 'undefined' ? window : undefined }) {
  const pathname = location?.pathname || '';
  const ids = idsFromPath(pathname);

  const selected = campaign && toId(campaign.id) ? campaign : null;
  const selectedWorld = selected ? toId(selected.world_id) : null;
  if (selected) {
    if (ids.campaign_id === selected.id && ids.world_id == null) ids.world_id = selectedWorld;
    if (ids.world_id != null && ids.campaign_id == null && selectedWorld === ids.world_id) ids.campaign_id = selected.id;
  }
  const inSelected = selected && ids.campaign_id === selected.id;

  const context = {
    route: `${pathname}${location?.search || ''}`,
    role: inSelected ? selected.userRole || null : null,
    app_version: APP_VERSION,
    viewport: win ? `${win.innerWidth}x${win.innerHeight}` : null,
    screen: win?.screen ? `${win.screen.width}x${win.screen.height}` : null,
    user_agent: win?.navigator?.userAgent || null,
    page_title: win?.document?.title || null,
    sent_at: new Date().toISOString(),
    recent: recentErrors(),
  };

  return { ...ids, context };
}
