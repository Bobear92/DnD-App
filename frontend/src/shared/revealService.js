import { createApiClient } from '@/lib/apiClient';
import { API_BASE } from '@/lib/api';

// What the GM has shared of a piece of world content, and with whom (docs/systems/worlds-and-visibility.md).
// Grants live on the world whichever address the content was opened from, so callers pass the content's own
// `world_id` (every world-content row carries it) — the same call works inside a campaign and on a world.
const api = createApiClient(`${API_BASE}/gm/worlds`, { headers: { 'Content-Type': 'application/json' } });

const revealService = {
  /**
   * { content_type, content_id, sections: [{key, label}], editable, grants: [{grantee_type, grantee_id, name,
   * campaign_status, piece, sections, can_edit}] } — `editable`: players can be given edit rights on this type.
   */
  getGrants: async (worldId, contentType, contentId) => {
    const res = await api.get(`/${worldId}/grants/${contentType}/${contentId}`);
    return res.data;
  },

  /**
   * Replace what one grantee has of the piece; `piece: false` and no sections removes them. Returns the new grants.
   * `can_edit` (a player with the piece only) lets them edit it; leaving it out takes it away.
   */
  setGrant: async (worldId, contentType, contentId, { grantee_type, grantee_id, piece, sections, can_edit }) => {
    const res = await api.put(`/${worldId}/grants/${contentType}/${contentId}`, {
      grantee_type, grantee_id, piece, sections, ...(can_edit ? { can_edit: true } : {}),
    });
    return res.data;
  },

  /**
   * Every saved version of an NPC / location / timeline event, newest first:
   * [{ id, editor_user_id, editor_name, created_at, snapshot }]. A player gets each version redacted like the piece.
   */
  getRevisions: async (worldId, contentType, contentId) => {
    const res = await api.get(`/${worldId}/revisions/${contentType}/${contentId}`);
    return res.data;
  },

  /** GM only: write a version back (recorded as a new version). Returns the history. */
  restoreRevision: async (worldId, contentType, contentId, revisionId) => {
    const res = await api.post(`/${worldId}/revisions/${contentType}/${contentId}/${revisionId}/restore`);
    return res.data;
  },

  /**
   * { campaigns: [{id, name, status}], players: [{id, username}] } — who the GM can share with. Given the piece, the
   * server narrows it for campaign-scoped content: a session is shared only with its campaign and that campaign's players.
   */
  getGrantees: async (worldId, contentType, contentId) => {
    const res = contentType && contentId != null
      ? await api.get(`/${worldId}/grantees`, { params: { content_type: contentType, content_id: contentId } })
      : await api.get(`/${worldId}/grantees`);
    return res.data;
  },
};

export default revealService;
